import type { TextBlock } from '../engine/types'
import { matchFamily } from '../viewer/textFonts'

// Text with styles that change from word to word: paragraphs of runs, as the editor holds it. A block read from the page becomes
// one of these; the editor changes it; and it is laid out (see `layoutRuns`) and written back.

/** How one stretch of text looks. `family` is a key the font list knows ("std:Helvetica", "sys:Calibri"). */
export interface RunStyle {
  family: string
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  /** 0xRRGGBB. */
  color: number
  /** Raised (1), lowered (-1) or on the line (0). */
  rise: -1 | 0 | 1
}

export interface RichRun extends RunStyle {
  text: string
}

/** A bullet or number before a paragraph; `indent` is how far from the marker the text starts. */
export interface RichList {
  kind: 'bullet' | 'number'
  marker: string
  style: RunStyle
  indent: number
}

export interface RichParagraph {
  runs: RichRun[]
  list?: RichList | null
}

export type RichDoc = RichParagraph[]

export const styleOf = (run: RunStyle): RunStyle => ({ family: run.family, size: run.size, bold: run.bold, italic: run.italic, underline: run.underline, color: run.color, rise: run.rise })

export const sameStyle = (a: RunStyle, b: RunStyle): boolean =>
  a.family === b.family && Math.abs(a.size - b.size) < 0.05 && a.bold === b.bold && a.italic === b.italic && a.underline === b.underline && a.color === b.color && a.rise === b.rise

/** Joins neighbouring runs of one style and drops empty ones (a paragraph keeps at least one, empty, run to remember its style). */
export function normalise(doc: RichDoc): RichDoc {
  return doc.map((paragraph) => {
    const runs: RichRun[] = []
    for (const run of paragraph.runs) {
      if (run.text.length === 0) continue
      const last = runs[runs.length - 1]
      if (last && sameStyle(last, run)) last.text += run.text
      else runs.push({ ...run })
    }
    if (runs.length === 0 && paragraph.runs.length > 0) runs.push({ ...paragraph.runs[0], text: '' })
    return { ...paragraph, runs }
  })
}

/** The text of a document, one paragraph per line (list markers are not part of it). */
export const docText = (doc: RichDoc): string => doc.map((paragraph) => paragraph.runs.map((run) => run.text).join('')).join('\n')

/** A document of plain text in one style. */
export function docFromText(text: string, style: RunStyle): RichDoc {
  return text.split('\n').map((line) => ({ runs: [{ ...style, text: line }] }))
}

/** A stable string for a document, to tell whether anything has changed. */
export const docKey = (doc: RichDoc): string => JSON.stringify(normalise(doc))

/** The style of the first letter of a document, or of the block it comes from. */
export function firstStyle(doc: RichDoc, fallback: RunStyle): RunStyle {
  for (const paragraph of doc) for (const run of paragraph.runs) return styleOf(run)
  return fallback
}

/** The indent of a list item when the file's own is not known: wide enough for the marker and a space. */
export const defaultIndent = (size: number): number => Math.max(14, size * 1.6)

/** A block read from the page as a document, its fonts matched to the ones the editor can use. */
export function docFromBlock(block: TextBlock, system: Parameters<typeof matchFamily>[1]): RichDoc {
  const style = (run: { fontName: string; size: number; bold: boolean; italic: boolean; underline: boolean; color: number; rise: -1 | 0 | 1 }): RunStyle => ({
    family: matchFamily(run.fontName, system),
    size: Math.round(run.size * 10) / 10,
    bold: run.bold,
    italic: run.italic,
    underline: run.underline,
    color: run.color,
    rise: run.rise
  })
  if (!block.paragraphs || block.paragraphs.length === 0) {
    return docFromText(block.text, style({ fontName: block.fontName, size: block.size, bold: block.bold, italic: block.italic, underline: false, color: block.color, rise: 0 }))
  }
  return normalise(
    block.paragraphs.map((paragraph) => ({
      runs: paragraph.runs.map((run) => ({ ...style(run), text: run.text })),
      list: paragraph.list
        ? { kind: paragraph.list.kind, marker: paragraph.list.marker.text, style: style(paragraph.list.marker), indent: Math.max(4, paragraph.list.bodyX - paragraph.list.markerX) }
        : null
    }))
  )
}

/** Changes the style of every run (and every list marker) of a document. */
export function mapStyles(doc: RichDoc, change: (style: RunStyle) => Partial<RunStyle>): RichDoc {
  return normalise(
    doc.map((paragraph) => ({
      runs: paragraph.runs.map((run) => ({ ...run, ...change(styleOf(run)) })),
      list: paragraph.list ? { ...paragraph.list, style: { ...paragraph.list.style, ...change(paragraph.list.style) } } : paragraph.list
    }))
  )
}

/** The marker text for the n-th (from 1) item of a numbered list. */
export const numberMarker = (n: number): string => `${n}.`
