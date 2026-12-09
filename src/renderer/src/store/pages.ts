import { create } from 'zustand'
import type { OpenedFile } from '@shared/ipc'
import { getEngine } from '../engine/pdfiumEngine'
import { PdfError, type MergeSource, type PageOperation } from '../engine/types'
import { startJob } from './activity'
import { openBytes, replaceDocument } from './documents'
import { pushHistory } from './edits'
import { openWizard } from './wizards'
import { guard } from './permissions'
import { useWorkspace, type DocumentInfo } from './workspace'

// --- Page ranges ------------------------------------------------------------

/**
 * Reads "1-3, 5, 8-" into zero-based page numbers, in the order written and without repeats.
 * Resolves to an error message when the text cannot be used.
 */
export function parsePageRanges(text: string, pageCount: number): { pages: number[] } | { error: string } {
  const trimmed = text.trim()
  if (trimmed === '') return { error: 'Enter page numbers, for example 1-3, 5.' }
  const pages: number[] = []
  const seen = new Set<number>()
  for (const part of trimmed.split(',')) {
    const token = part.trim()
    const match = token.match(/^(\d+)?\s*(-)?\s*(\d+)?$/)
    if (!token || !match || (!match[1] && !match[3])) return { error: `“${token || part}” isn’t a valid page range. Use numbers like 1-3, 5.` }
    const from = match[1] ? Number(match[1]) : 1
    const to = match[2] ? (match[3] ? Number(match[3]) : pageCount) : from
    if (from < 1 || to < 1 || from > pageCount || to > pageCount) {
      return { error: `Enter page numbers from 1 to ${pageCount}.` }
    }
    const step = from <= to ? 1 : -1
    for (let page = from; step > 0 ? page <= to : page >= to; page += step) {
      if (!seen.has(page - 1)) {
        seen.add(page - 1)
        pages.push(page - 1)
      }
    }
  }
  return { pages }
}

/** [0, 1, 2, 4] becomes "1-3, 5". */
export function formatPageRanges(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j > i ? `${sorted[i] + 1}-${sorted[j] + 1}` : String(sorted[i] + 1))
    i = j + 1
  }
  return parts.join(', ')
}

// --- Dialog state -----------------------------------------------------------

/** A file waiting in the Combine dialog before it is added to the list. */
export interface CombineSeed {
  name: string
  data: ArrayBuffer
  password: string
}

interface PageDialogs {
  extractTab: string | null
  splitTab: string | null
  /** `replace` names the pages the chosen ones take the place of (Replace instead of Insert). */
  insert: { tabId: string; file: OpenedFile; replace?: number[] } | null
}

export const usePageDialogs = create<PageDialogs>(() => ({
  extractTab: null,
  splitTab: null,
  insert: null
}))

export const openExtractDialog = (tabId: string): void => usePageDialogs.setState({ extractTab: tabId })
export const openSplitDialog = (tabId: string): void => usePageDialogs.setState({ splitTab: tabId })
export const openCombineDialog = (seed: CombineSeed[] = []): void => void openWizard('combine', { seed })
export function closePageDialogs(): void {
  usePageDialogs.setState({ extractTab: null, splitTab: null, insert: null })
}

/** Asks for a PDF to take pages from, then opens the Insert dialog for it. */
export async function chooseFileToInsert(tabId: string, replace?: number[]): Promise<void> {
  const files = await window.api.openFileDialog()
  if (files.length === 0) return
  if (files.length > 1) {
    useWorkspace.getState().notify('info', 'Folio used only the first file. To join several files, use Combine files.')
  }
  usePageDialogs.setState({ insert: { tabId, file: files[0], replace } })
}

/** Opens the Combine dialog, starting with the given document in the list (if any). */
export async function startCombine(tabId?: string): Promise<void> {
  const info = tabId ? useWorkspace.getState().documents[tabId] : undefined
  if (!info) {
    openCombineDialog()
    return
  }
  const data = await getEngine().save(info.engineId)
  openCombineDialog([{ name: info.name, data, password: info.password }])
}

// --- Changing the pages of an open document ---------------------------------

const baseName = (name: string): string => name.replace(/\.pdf$/i, '')

function failure(error: unknown, what: string): void {
  const message = error instanceof PdfError || error instanceof Error ? error.message : String(error)
  useWorkspace.getState().notify('error', `${what} (${message})`)
}

/** What a change to a whole document produces: the new file and, if it changed, the password to open it with. */
export interface ChangedFile {
  data: ArrayBuffer
  password?: string
}

/**
 * Replaces a tab's document with a file made from its current contents, and records the file as
 * it was so Undo can bring it back. Resolves to null when the change was made (or `produce`
 * returned null because there was nothing to change), or to the error that stopped it.
 */
export async function runChange(
  tabId: string,
  label: string,
  produce: (before: ArrayBuffer, info: DocumentInfo) => Promise<ChangedFile | null>,
  select?: number[]
): Promise<Error | null> {
  const workspace = useWorkspace.getState()
  const info = workspace.documents[tabId]
  if (!info || workspace.views[tabId]?.busy) return new Error('Folio is still working on this document. Try again in a moment.')
  workspace.patchView(tabId, { busy: true })
  try {
    // Saving first means edits not yet saved to disk are part of the file that is changed.
    const before = await getEngine().save(info.engineId)
    const changed = await produce(before, info)
    if (!changed) return null
    await replaceDocument(tabId, changed.data, changed.password)
    pushHistory(tabId, { kind: 'structure', page: 0, label, before, password: info.password })
    if (select) useWorkspace.getState().patchView(tabId, { pageSelection: select })
    return null
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  } finally {
    useWorkspace.getState().patchView(tabId, { busy: false })
  }
}

/** Applies page operations to a tab's document and reloads it. Resolves to true if the change was made. */
async function changePages(
  tabId: string,
  label: string,
  operations: PageOperation[],
  select?: number[]
): Promise<boolean> {
  if (!guard(tabId, 'assemble')) return false
  const error = await runChange(
    tabId,
    label,
    async (before, info) => ({ data: await getEngine().transform({ data: before, password: info.password }, operations) }),
    select
  )
  if (error) failure(error, `Couldn’t ${label.toLowerCase()}. Try again.`)
  return error === null
}

export function rotatePages(tabId: string, pages: number[], quarterTurns: 1 | 2 | 3): Promise<boolean> {
  if (pages.length === 0) return Promise.resolve(false)
  return changePages(tabId, 'Rotate pages', [{ type: 'rotate', pages, quarterTurns }], pages)
}

export function deletePages(tabId: string, pages: number[]): Promise<boolean> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info || pages.length === 0) return Promise.resolve(false)
  if (pages.length >= info.pageCount) {
    useWorkspace.getState().notify('warning', 'A document needs at least one page, so you can’t remove them all. Select fewer pages.')
    return Promise.resolve(false)
  }
  return changePages(tabId, 'Delete pages', [{ type: 'delete', pages }], []).then((ok) => {
    if (ok) {
      useWorkspace.getState().notify('info', `Deleted ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}.`, { label: 'Undo', run: () => void import('./edits').then((edits) => edits.undo(tabId)) })
    }
    return ok
  })
}

/** Moves pages so they come just before page `before` (use the page count to move to the end). */
export function movePages(tabId: string, pages: number[], before: number): Promise<boolean> {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  if (sorted.length === 0) return Promise.resolve(false)
  // After the moved pages leave, the drop position shifts left by those that were ahead of it.
  const to = before - sorted.filter((page) => page < before).length
  const alreadyThere = sorted.every((page, i) => page === to + i)
  if (alreadyThere) return Promise.resolve(false)
  return changePages(
    tabId,
    'Move pages',
    [{ type: 'move', pages: sorted, to }],
    sorted.map((_, i) => to + i)
  )
}

/** Adds blank pages after page `after` (-1 puts them first), the size of the neighbouring page. */
export function insertBlankPages(tabId: string, after: number, count = 1): Promise<boolean> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return Promise.resolve(false)
  const neighbour = info.pages[Math.max(0, Math.min(info.pageCount - 1, after))]
  const at = after + 1
  return changePages(
    tabId,
    'Insert blank page',
    [{ type: 'insertBlank', at, count, width: neighbour.width, height: neighbour.height }],
    Array.from({ length: count }, (_, i) => at + i)
  )
}

/** Adds pages of another file at position `at` (0 puts them first). */
export function insertPagesFromFile(
  tabId: string,
  file: { data: ArrayBuffer; password: string },
  pages: number[],
  at: number
): Promise<boolean> {
  return changePages(
    tabId,
    'Insert pages',
    [{ type: 'insertPages', at, source: file, pages }],
    pages.map((_, i) => at + i)
  )
}

/** Takes the chosen pages out and puts pages of another file in their place (after the last of them). */
export function replacePagesFromFile(
  tabId: string,
  file: { data: ArrayBuffer; password: string },
  pages: number[],
  replace: number[]
): Promise<boolean> {
  const sorted = [...new Set(replace)].sort((a, b) => a - b)
  const at = sorted[sorted.length - 1] + 1
  // The new pages come in after the last replaced one, so the replaced pages keep their numbers until they are deleted.
  const first = at - sorted.length
  return changePages(
    tabId,
    'Replace pages',
    [
      { type: 'insertPages', at, source: file, pages },
      { type: 'delete', pages: sorted }
    ],
    pages.map((_, i) => first + i)
  )
}

/** The document's current bytes, including edits that are not saved yet. */
async function currentBytes(tabId: string): Promise<{ data: ArrayBuffer; password: string; name: string } | null> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return null
  return { data: await getEngine().save(info.engineId), password: info.password, name: info.name }
}

/** Copies pages into a new document that opens in its own tab, ready to be saved. */
export async function extractToNewTab(tabId: string, pages: number[], removeFromOriginal: boolean): Promise<boolean> {
  if (!guard(tabId, 'copy')) return false
  try {
    const source = await currentBytes(tabId)
    if (!source) return false
    const [file] = await getEngine().extract(source, [pages])
    await openBytes(`${baseName(source.name)} (pages ${formatPageRanges(pages)}).pdf`, file)
    if (removeFromOriginal) {
      // The new tab took focus; the removal still applies to the original.
      await deletePages(tabId, pages)
    }
    return true
  } catch (error) {
    failure(error, 'Couldn’t extract the pages. Try again.')
    return false
  }
}

/** Cuts the document into files, one per group of pages, and saves them into a folder the user picks. */
export async function splitToFolder(tabId: string, groups: number[][], prefix: string): Promise<boolean> {
  if (!guard(tabId, 'copy')) return false
  try {
    const source = await currentBytes(tabId)
    if (!source) return false
    const files = await getEngine().extract(source, groups)
    const digits = String(groups.length).length
    const saved = await window.api.saveFilesToFolder(
      files.map((data, index) => ({
        name: `${prefix} - part ${String(index + 1).padStart(digits, '0')} (pages ${formatPageRanges(groups[index])}).pdf`,
        data: new Uint8Array(data)
      }))
    )
    if (!saved) return false
    useWorkspace.getState().notify('info', `Saved ${saved.written} ${saved.written === 1 ? 'file' : 'files'} to ${saved.folder}.`)
    return true
  } catch (error) {
    failure(error, 'Couldn’t split the document. Try again.')
    return false
  }
}

// --- Combining files --------------------------------------------------------

/** The number of pages in PDF bytes. Rejects with a PdfError when the file needs a password or is damaged. */
export async function countPages(data: ArrayBuffer, password: string): Promise<number> {
  const engine = getEngine()
  const opened = await engine.open(data.slice(0), password)
  await engine.close(opened.docId)
  return opened.pageCount
}

/** Joins files into one new document that opens in its own tab. */
export async function combineIntoNewTab(sources: MergeSource[]): Promise<boolean> {
  const job = startJob(`Combining ${sources.length} files`)
  try {
    const merged = await getEngine().merge(sources)
    const tabId = await openBytes('Combined.pdf', merged)
    job.done('Opened in a new tab', { tabId })
    return true
  } catch (error) {
    failure(error, 'Couldn’t combine the files. Try again.')
    job.fail(error instanceof Error ? error.message : String(error))
    return false
  }
}
