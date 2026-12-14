import { getEngine } from '../engine/pdfiumEngine'
import type { PageRect } from '../engine/types'
import { isDark, rect, redactMark } from '../viewer/annotationFactory'
import { useRedactSettings } from '../viewer/markupTools'
import { addAnnotations, changeAnnotations } from './edits'
import { redactionMarks } from './security'
import { useWorkspace } from './workspace'

/** Gives every redaction mark the same fill and/or overlay text, in one undo step per page. Marks made later use the saved settings. */
export async function restyleMarks(tabId: string, look: { fill?: string; overlayText?: string }): Promise<void> {
  const byPage = new Map<number, ReturnType<typeof redactionMarks>>()
  for (const mark of redactionMarks(tabId)) byPage.set(mark.pageIndex, [...(byPage.get(mark.pageIndex) ?? []), mark])
  for (const [page, marks] of byPage) {
    const afters = marks.map((mark) => ({
      ...mark,
      ...(look.fill !== undefined ? { color: look.fill, overlayColor: isDark(look.fill) ? '#FFFFFF' : '#000000' } : {}),
      ...(look.overlayText !== undefined ? { overlayText: look.overlayText } : {})
    }))
    await changeAnnotations(tabId, page, afters as typeof marks, 'Change redaction look')
  }
}

/** The kinds of personal data the Find dialog can look for. */
export type PatternId = 'ssn' | 'email' | 'phone' | 'card' | 'date'

interface Pattern {
  label: string
  example: string
  regex: RegExp
  /** A further check on a candidate, to cut false matches. */
  accept?: (text: string) => boolean
}

/** Luhn check, so a long number is only taken for a card number when its check digit adds up. */
function luhn(text: string): boolean {
  const digits = text.replace(/\D/g, '')
  if (digits.length < 13 || digits.length > 19) return false
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
  }
  return sum % 10 === 0
}

export const PATTERNS: Record<PatternId, Pattern> = {
  ssn: { label: 'Social Security numbers', example: '123-45-6789', regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  email: {
    label: 'Email addresses',
    example: 'name@example.com',
    regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
  },
  phone: {
    label: 'Phone numbers',
    example: '(555) 123-4567',
    regex: /(?:\+?\d{1,3}[ .-])?(?:\(\d{3}\)|\b\d{3})[ .-]?\d{3}[ .-]?\d{4}\b/g
  },
  card: { label: 'Credit card numbers', example: '4111 1111 1111 1111', regex: /\b(?:\d[ -]?){12,18}\d\b/g, accept: luhn },
  date: {
    label: 'Dates',
    example: '31/12/2024',
    regex: /\b(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g
  }
}

export type FindQuery = { kind: 'text'; text: string; matchCase: boolean } | { kind: 'patterns'; patterns: PatternId[] }

export interface Target {
  page: number
  rects: PageRect[]
  /** The text that was found. */
  text: string
}

export interface FindResult {
  targets: Target[]
  /** Strings that were seen in the page text but whose position could not be found. */
  unlocated: number
  /** True when the limit on matches was reached. */
  truncated: boolean
}

const MATCH_LIMIT = 1000

/** The distinct strings on a page's lines that a pattern recognises. */
function candidates(lines: string[], ids: PatternId[]): Set<string> {
  const found = new Set<string>()
  for (const line of lines) {
    for (const id of ids) {
      const pattern = PATTERNS[id]
      for (const match of line.matchAll(new RegExp(pattern.regex))) {
        const text = match[0].trim()
        if (!pattern.accept || pattern.accept(text)) found.add(text)
      }
    }
  }
  return found
}

/**
 * Looks through a document for text to redact. Patterns are recognised in each page's text; the
 * strings they find are then located with the engine's own search, so the marks line up with the glyphs.
 */
export async function findTargets(
  tabId: string,
  query: FindQuery,
  progress: (done: number, total: number) => void,
  cancelled: () => boolean
): Promise<FindResult> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return { targets: [], unlocated: 0, truncated: false }
  const engine = getEngine()
  const targets: Target[] = []
  let unlocated = 0
  let truncated = false

  const locate = async (text: string, matchCase: boolean): Promise<void> => {
    const result = await engine.search(info.engineId, text, matchCase, MATCH_LIMIT).promise
    if (result.truncated) truncated = true
    if (result.matches.length === 0) unlocated++
    for (const match of result.matches) targets.push({ page: match.page, rects: match.rects, text })
  }

  if (query.kind === 'text') {
    if (query.text.length > 0) await locate(query.text, query.matchCase)
    progress(1, 1)
    return { targets, unlocated: 0, truncated }
  }

  const strings = new Set<string>()
  for (let page = 0; page < info.pageCount; page++) {
    if (cancelled()) return { targets: [], unlocated: 0, truncated: false }
    const lines = await engine.getPageText(info.engineId, page)
    for (const text of candidates(lines.map((line) => line.text), query.patterns)) strings.add(text)
    progress(page + 1, info.pageCount * 2)
  }
  let done = 0
  for (const text of strings) {
    if (cancelled()) return { targets: [], unlocated: 0, truncated: false }
    await locate(text, true)
    progress(info.pageCount + ++done * (info.pageCount / Math.max(1, strings.size)), info.pageCount * 2)
  }
  return { targets, unlocated, truncated }
}

/** Places a redaction mark on each target as one undoable step. Resolves to how many marks were added. */
export async function markTargets(tabId: string, targets: Target[]): Promise<number> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return 0
  const settings = useRedactSettings.getState().settings
  return addAnnotations(
    tabId,
    targets.map((target) => ({
      page: target.page,
      annotation: redactMark(
        target.page,
        target.rects.map((r) => rect(r.x, r.y, r.width, r.height)),
        settings
      )
    })),
    'Mark for redaction'
  )
}
