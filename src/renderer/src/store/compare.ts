import { create } from 'zustand'
import { diffArrays } from 'diff'
import { getEngine } from '../engine/pdfiumEngine'
import { PdfError, type DocumentWords, type PageRect } from '../engine/types'
import { rect, textMarkup } from '../viewer/annotationFactory'
import { useToolStyles } from '../viewer/markupTools'
import { addAnnotations } from './edits'
import { openWizard } from './wizards'
import { useWorkspace } from './workspace'

// Comparing two documents word by word, in reading order. The open document is the newer one:
// words only in it are "added", words only in the other file are "removed".

export interface Change {
  kind: 'added' | 'removed'
  /** Zero-based page in the newer document (added) or the older file (removed). */
  page: number
  text: string
  rects: PageRect[]
}

export interface Comparison {
  oldName: string
  newName: string
  changes: Change[]
  oldWords: number
  newWords: number
  /** True when the two are too different to compare word by word. */
  tooDifferent: boolean
}

interface CompareState {
  tabId: string | null
  running: boolean
  comparison: Comparison | null
  error: string | null
  /** An older file waiting for its password. */
  needPassword: { name: string; data: ArrayBuffer; retry: boolean } | null
}

export const useCompareDialog = create<CompareState>(() => ({ tabId: null, running: false, comparison: null, error: null, needPassword: null }))

export const openCompareDialog = (tabId: string): void =>
  useCompareDialog.setState({ tabId, running: false, comparison: null, error: null, needPassword: null })
export const closeCompareDialog = (): void =>
  useCompareDialog.setState({ tabId: null, running: false, comparison: null, error: null, needPassword: null })

/** Opens the Compare files wizard, pre-seeding the given open document as the old file (if any). */
export async function startCompare(tabId?: string): Promise<void> {
  const info = tabId ? useWorkspace.getState().documents[tabId] : undefined
  if (!info) {
    openWizard('compare')
    return
  }
  const data = await getEngine().save(info.engineId)
  openWizard('compare', { compareSeed: { path: info.path, name: info.name, data, password: info.password, tabId } })
}

interface Token {
  text: string
  page: number
  rect: PageRect
}

const tokensOf = (words: DocumentWords): Token[] =>
  words.pages.flatMap((page) => page.words.map((word) => ({ text: word.text, page: page.index, rect: { x: word.x, y: word.y, width: word.width, height: word.height } })))

/** Joins boxes on the same line that sit next to each other. */
function mergeRects(rects: PageRect[]): PageRect[] {
  const merged: PageRect[] = []
  for (const next of rects) {
    const last = merged[merged.length - 1]
    const sameLine = last && Math.abs(last.y + last.height / 2 - (next.y + next.height / 2)) < Math.min(last.height, next.height) * 0.5
    if (last && sameLine && next.x - (last.x + last.width) < Math.max(last.height, 8)) {
      const left = Math.min(last.x, next.x)
      const top = Math.min(last.y, next.y)
      const right = Math.max(last.x + last.width, next.x + next.width)
      const bottom = Math.max(last.y + last.height, next.y + next.height)
      merged[merged.length - 1] = { x: left, y: top, width: right - left, height: bottom - top }
    } else {
      merged.push({ ...next })
    }
  }
  return merged
}

/** The differences between two sets of words. */
export function compareWords(oldWords: DocumentWords, newWords: DocumentWords): { changes: Change[]; tooDifferent: boolean } {
  const before = tokensOf(oldWords)
  const after = tokensOf(newWords)
  const parts = diffArrays(
    before.map((token) => token.text),
    after.map((token) => token.text),
    { maxEditLength: 4000 }
  )
  if (!parts) return { changes: [], tooDifferent: true }
  const changes: Change[] = []
  let oldAt = 0
  let newAt = 0
  for (const part of parts) {
    const count = part.value.length
    if (part.removed) {
      const run = before.slice(oldAt, oldAt + count)
      oldAt += count
      pushChange(changes, 'removed', run)
    } else if (part.added) {
      const run = after.slice(newAt, newAt + count)
      newAt += count
      pushChange(changes, 'added', run)
    } else {
      oldAt += count
      newAt += count
    }
  }
  return { changes, tooDifferent: false }
}

/** A run of changed words becomes one change per page. */
function pushChange(changes: Change[], kind: Change['kind'], run: Token[]): void {
  for (let start = 0; start < run.length; ) {
    let end = start
    while (end + 1 < run.length && run[end + 1].page === run[start].page) end++
    const slice = run.slice(start, end + 1)
    changes.push({ kind, page: slice[0].page, text: slice.map((token) => token.text).join(' '), rects: mergeRects(slice.map((token) => token.rect)) })
    start = end + 1
  }
}

/** Compares the tab's document with an older file. */
export async function compareWith(name: string, data: ArrayBuffer, password: string): Promise<void> {
  const { tabId } = useCompareDialog.getState()
  const info = tabId ? useWorkspace.getState().documents[tabId] : undefined
  if (!tabId || !info) return
  useCompareDialog.setState({ running: true, error: null, comparison: null, needPassword: null })
  const engine = getEngine()
  let oldId: number | null = null
  try {
    try {
      oldId = (await engine.open(data.slice(0), password)).docId
    } catch (error) {
      if (error instanceof PdfError && (error.code === 'password-required' || error.code === 'wrong-password')) {
        useCompareDialog.setState({ running: false, needPassword: { name, data, retry: error.code === 'wrong-password' } })
        return
      }
      throw error
    }
    const [oldWords, newWords] = [await engine.readWords(oldId), await engine.readWords(info.engineId)]
    const result = compareWords(oldWords, newWords)
    useCompareDialog.setState({
      running: false,
      comparison: {
        oldName: name,
        newName: info.name,
        changes: result.changes,
        oldWords: tokensOf(oldWords).length,
        newWords: tokensOf(newWords).length,
        tooDifferent: result.tooDifferent
      }
    })
  } catch (error) {
    useCompareDialog.setState({ running: false, error: error instanceof Error ? error.message : String(error) })
  } finally {
    if (oldId !== null) await engine.close(oldId).catch(() => undefined)
  }
}

/** Highlights the added text in the open document, as one undoable step. Resolves to how many places were marked. */
export async function markAdditions(tabId: string, changes: Change[]): Promise<number> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return 0
  const style = { ...useToolStyles.getState().styles.highlight, color: '#7CE26B' }
  const items = changes
    .filter((change) => change.kind === 'added')
    .map((change) => ({
      page: change.page,
      annotation: textMarkup('highlight', change.page, change.rects.map((r) => rect(r.x, r.y, r.width, r.height)), style)
    }))
  const count = await addAnnotations(tabId, items, 'Mark changes')
  return count
}
