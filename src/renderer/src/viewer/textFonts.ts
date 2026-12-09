import { create } from 'zustand'
import type { SystemFont } from '@shared/ipc'
import type { LaidLine, LaidSegment, TextFontChoice } from '../engine/types'

// The fonts the text editor can use: the three standard PDF families (always available, never embedded) and the
// TrueType fonts installed in Windows (embedded whole when used). Also measuring and wrapping text in a font, so what the
// editor shows and what is written to the file break lines in the same places.

export interface FontFamily {
  /** 'std:Helvetica' or 'sys:Calibri'. */
  key: string
  label: string
  kind: 'standard' | 'system'
}

interface StandardFamily extends FontFamily {
  css: string
  names: { regular: string; bold: string; italic: string; boldItalic: string }
}

const STANDARD: StandardFamily[] = [
  {
    key: 'std:Helvetica',
    label: 'Helvetica',
    kind: 'standard',
    css: 'Arial, Helvetica, sans-serif',
    names: { regular: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', boldItalic: 'Helvetica-BoldOblique' }
  },
  {
    key: 'std:Times',
    label: 'Times',
    kind: 'standard',
    css: '"Times New Roman", Times, serif',
    names: { regular: 'Times-Roman', bold: 'Times-Bold', italic: 'Times-Italic', boldItalic: 'Times-BoldItalic' }
  },
  {
    key: 'std:Courier',
    label: 'Courier',
    kind: 'standard',
    css: '"Courier New", Courier, monospace',
    names: { regular: 'Courier', bold: 'Courier-Bold', italic: 'Courier-Oblique', boldItalic: 'Courier-BoldOblique' }
  }
]

export const STANDARD_FAMILIES: FontFamily[] = STANDARD

interface Variants {
  regular?: SystemFont
  bold?: SystemFont
  italic?: SystemFont
  boldItalic?: SystemFont
}

interface FontStore {
  /** Installed families by name, with the faces each has. */
  system: Map<string, Variants>
  state: 'idle' | 'loading' | 'ready'
  load(): void
}

export const useFonts = create<FontStore>((set, get) => ({
  system: new Map(),
  state: 'idle',
  load: () => {
    if (get().state !== 'idle') return
    set({ state: 'loading' })
    void window.api.listSystemFonts().then(
      (fonts) => {
        const system = new Map<string, Variants>()
        for (const font of fonts) {
          const variants = system.get(font.family) ?? {}
          const slot = font.bold ? (font.italic ? 'boldItalic' : 'bold') : font.italic ? 'italic' : 'regular'
          variants[slot] ??= font
          system.set(font.family, variants)
        }
        set({ system, state: 'ready' })
      },
      () => set({ state: 'ready' })
    )
  }
}))

/**
 * Resolves once the installed fonts have been listed (starting the listing if it has not begun). Matching a font name in a file to
 * an installed family before this gives an empty list, and everything falls back to Helvetica.
 */
export function fontsReady(): Promise<void> {
  const store = useFonts.getState()
  store.load()
  if (store.state === 'ready') return Promise.resolve()
  return new Promise((resolve) => {
    const stop = useFonts.subscribe((next) => {
      if (next.state === 'ready') {
        stop()
        resolve()
      }
    })
  })
}

/** Every family to choose from: the standard ones, then the installed ones by name. */
export function familyList(system: Map<string, Variants>): { standard: FontFamily[]; installed: FontFamily[] } {
  const installed = [...system.keys()].sort((a, b) => a.localeCompare(b)).map((name): FontFamily => ({ key: `sys:${name}`, label: name, kind: 'system' }))
  return { standard: STANDARD_FAMILIES, installed }
}

/** A font as the editor asks for it: a family and whether bold and italic are wanted. */
export interface FontSelection {
  family: string
  bold: boolean
  italic: boolean
}

/** What a selection comes to: a face that can be loaded, drawn with and measured. */
export interface ResolvedFont {
  /** The CSS font-family to draw with. */
  css: string
  /** The CSS font shorthand pieces for a face that is really bold or italic (a standard font is styled by CSS, a loaded face already is). */
  weight: 'normal' | 'bold'
  style: 'normal' | 'italic'
  /** What the file gets. */
  choice: { standard: string } | { fontId: number }
  /** Whether the family has a bold or an italic face to switch to. */
  hasBold: boolean
  hasItalic: boolean
  /** Whether the face in use is bold or italic (a family without a bold face stays regular). */
  isBold: boolean
  isItalic: boolean
}

export function resolveFont(selection: FontSelection, system: Map<string, Variants>): ResolvedFont {
  if (selection.family.startsWith('sys:')) {
    const variants = system.get(selection.family.slice(4))
    if (variants) {
      const { bold, italic } = selection
      const order = bold && italic ? ['boldItalic', 'bold', 'italic', 'regular'] : bold ? ['bold', 'boldItalic', 'regular', 'italic'] : italic ? ['italic', 'boldItalic', 'regular', 'bold'] : ['regular', 'bold', 'italic', 'boldItalic']
      // Prefer a face that matches what was asked; never one that adds a style that was not.
      const face = (order as (keyof Variants)[])
        .map((slot) => variants[slot])
        .find((candidate) => candidate && (bold || !candidate.bold) && (italic || !candidate.italic)) ?? (order as (keyof Variants)[]).map((slot) => variants[slot]).find(Boolean)!
      return {
        css: `"folio-font-${face.id}"`,
        weight: 'normal',
        style: 'normal',
        choice: { fontId: face.id },
        hasBold: !!(variants.bold || variants.boldItalic),
        hasItalic: !!(variants.italic || variants.boldItalic),
        isBold: face.bold,
        isItalic: face.italic
      }
    }
  }
  const standard = STANDARD.find((family) => family.key === selection.family) ?? STANDARD[0]
  const name = selection.bold ? (selection.italic ? standard.names.boldItalic : standard.names.bold) : selection.italic ? standard.names.italic : standard.names.regular
  return {
    css: standard.css,
    weight: selection.bold ? 'bold' : 'normal',
    style: selection.italic ? 'italic' : 'normal',
    choice: { standard: name },
    hasBold: true,
    hasItalic: true,
    isBold: selection.bold,
    isItalic: selection.italic
  }
}

// --- Loading a face ----------------------------------------------------------------

const bytesById = new Map<number, ArrayBuffer>()
const loading = new Map<number, Promise<void>>()

/** Makes a face usable for drawing and measuring (a standard font needs nothing). */
export function ensureLoaded(font: ResolvedFont): Promise<void> {
  if (!('fontId' in font.choice)) return Promise.resolve()
  const id = font.choice.fontId
  const pending = loading.get(id)
  if (pending) return pending
  const job = (async () => {
    const bytes = await window.api.readSystemFont(id)
    if (!bytes) throw new Error('Folio couldn’t read this font. Choose a different font.')
    const copy = bytes.slice().buffer
    bytesById.set(id, copy)
    const face = new FontFace(`folio-font-${id}`, copy.slice(0))
    await face.load()
    document.fonts.add(face)
  })()
  loading.set(id, job)
  job.catch(() => loading.delete(id))
  return job
}

/** The font as the engine takes it: a standard name, or the bytes of the face (which must have been loaded). */
export function engineFont(font: ResolvedFont): TextFontChoice {
  if ('standard' in font.choice) return { standard: font.choice.standard }
  const bytes = bytesById.get(font.choice.fontId)
  if (!bytes) throw new Error('The font hasn’t loaded yet. Try again in a moment.')
  return { data: bytes.slice(0) }
}

// --- Measuring and wrapping ------------------------------------------------------------

let canvas: CanvasRenderingContext2D | null = null
const MEASURE_SIZE = 100

function context(font: ResolvedFont): CanvasRenderingContext2D {
  canvas ??= document.createElement('canvas').getContext('2d')!
  canvas.font = `${font.style} ${font.weight} ${MEASURE_SIZE}px ${font.css}`
  // The file places each letter by its width alone, so measure the same way.
  canvas.fontKerning = 'none'
  return canvas
}

export function textWidth(font: ResolvedFont, text: string, size: number): number {
  return (context(font).measureText(text).width * size) / MEASURE_SIZE
}

/** The font's ascent and descent as fractions of the size, for placing a baseline inside a line box. */
export function fontMetrics(font: ResolvedFont): { ascent: number; descent: number } {
  const metrics = context(font).measureText('Hg')
  return { ascent: metrics.fontBoundingBoxAscent / MEASURE_SIZE, descent: metrics.fontBoundingBoxDescent / MEASURE_SIZE }
}

/** Breaks one paragraph into lines no wider than `width` (a word wider than that is cut where it runs out). */
function wrap(font: ResolvedFont, text: string, size: number, width: number): string[] {
  const lines: string[] = []
  let line = ''
  const push = (): void => {
    lines.push(line)
    line = ''
  }
  for (const word of text.split(' ')) {
    const attempt = line === '' ? word : `${line} ${word}`
    if (textWidth(font, attempt, size) <= width || line === '') {
      if (line === '' && textWidth(font, word, size) > width) {
        // A single word that is too long: fill lines letter by letter.
        let piece = ''
        for (const letter of Array.from(word)) {
          if (piece !== '' && textWidth(font, piece + letter, size) > width) {
            lines.push(piece)
            piece = ''
          }
          piece += letter
        }
        line = piece
      } else {
        line = attempt
      }
    } else {
      push()
      line = word
    }
  }
  push()
  return lines
}

export interface Layout {
  font: ResolvedFont
  size: number
  /** Left edge and width of the area the text is set in. */
  left: number
  width: number
  align: 'left' | 'center' | 'right'
  pitch: number
  /** The baseline of the first line. */
  baseline: number
}

/** Lays text out in a block's area: where each line starts, its baseline and its width. */
export function layoutText(text: string, layout: Layout): LaidLine[] {
  const lines: LaidLine[] = []
  for (const paragraph of text.split('\n')) {
    for (const piece of wrap(layout.font, paragraph.replace(/[ \t]+/g, ' ').replace(/^ | $/g, ''), layout.size, layout.width)) {
      const width = textWidth(layout.font, piece, layout.size)
      const offset = layout.align === 'center' ? (layout.width - width) / 2 : layout.align === 'right' ? layout.width - width : 0
      lines.push({ text: piece, x: layout.left + offset, baseline: layout.baseline + lines.length * layout.pitch, width })
    }
  }
  return lines
}

// --- Finding the font a block already has -------------------------------------------------------

const key = (name: string): string =>
  name
    .replace(/^[A-Z]{6}\+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

const STYLE_WORDS = /(bolditalic|boldoblique|bold|italic|oblique|regular|medium|semibold|black|heavy|light|psmt|mt|ps)+$/

/** How a font name in the file came to be matched, for finding out why a font fell back. */
export interface FontMatch {
  /** The family chosen: 'sys:Calibri' or 'std:Helvetica'. */
  family: string
  /**
   * 'postscript': an installed face with this very PostScript name; 'standard': one of the standard PDF fonts, which every viewer
   * has; 'exact': an installed family of the same name; 'prefix': an installed family whose name starts the same way (a looser
   * guess); 'class': no installed family, so a standard one by what the name suggests (Courier for monospace, Times for serif);
   * 'default': nothing matched, so Helvetica.
   */
  via: 'postscript' | 'standard' | 'exact' | 'prefix' | 'class' | 'default'
  /** The name with the subset prefix and style words taken off, which is what was compared. */
  wanted: string
}

/** Matches a font name in the file to a family, and says how. */
export function explainMatch(fontName: string, system: Map<string, Variants>): FontMatch {
  const wanted = key(fontName).replace(STYLE_WORDS, '')
  const bare = fontName.replace(/^[A-Z]{6}\+/, '')
  // The face's own PostScript name is the surest match (and keeps a Semibold or Light face as it is).
  const named = key(bare)
  if (named.length > 1) {
    for (const [family, variants] of system) {
      for (const face of Object.values(variants)) {
        if (face && face.postscript !== '' && key(face.postscript) === named) return { family: `sys:${family}`, via: 'postscript', wanted }
      }
    }
  }
  // The standard PDF fonts are named as they are in the file and need nothing installed.
  const standard = /^(Helvetica|Courier|Times)(?:-|,|$)/i.exec(bare)
  if (standard) return { family: `std:${standard[1][0].toUpperCase()}${standard[1].slice(1).toLowerCase()}`, via: 'standard', wanted }
  if (wanted.length > 1) {
    let found: string | null = null
    let exact = false
    for (const family of system.keys()) {
      const candidate = key(family)
      if (candidate === wanted || (candidate.length > 3 && (wanted.startsWith(candidate) || candidate.startsWith(wanted)))) {
        // The closest name wins over a longer one that merely starts the same way.
        if (found === null || Math.abs(candidate.length - wanted.length) < Math.abs(key(found).length - wanted.length)) {
          found = family
          exact = candidate === wanted
        }
      }
    }
    if (found) return { family: `sys:${found}`, via: exact ? 'exact' : 'prefix', wanted }
  }
  if (/courier|mono|consolas|lucidaconsole/i.test(fontName)) return { family: 'std:Courier', via: 'class', wanted }
  if (/times|serif|georgia|garamond|roman|cambria|minion|palatino|book/i.test(fontName) && !/sans/i.test(fontName)) return { family: 'std:Times', via: 'class', wanted }
  return { family: 'std:Helvetica', via: 'default', wanted }
}

/** The family a font name in the file belongs to: an installed one of that name, or the closest standard one. */
export function matchFamily(fontName: string, system: Map<string, Variants>): string {
  return explainMatch(fontName, system).family
}

// --- Text in several styles -------------------------------------------------------------

/** A stretch of text ready to measure: its face resolved. */
export interface StyledRun {
  text: string
  font: ResolvedFont
  size: number
  color: number
  underline: boolean
  rise: -1 | 0 | 1
}

export interface StyledParagraph {
  runs: StyledRun[]
  /** A bullet or number: the marker's own style, and how far the text is from where the marker starts. */
  list?: { marker: StyledRun; indent: number } | null
}

export interface RunsLayout {
  left: number
  width: number
  align: 'left' | 'center' | 'right' | 'justify'
  /** Line spacing: the distance from one baseline to the next, as a multiple of the line's largest size. */
  ratio: number
  /** The baseline of the first line. */
  baseline: number
  /** Horizontal scale of the letters (1 = as drawn by the font). */
  hscale: number
  /** Extra space after each paragraph, in points. */
  spaceAfter: number
  /** The size an empty paragraph takes its height from. */
  emptySize: number
}

/** Raised and lowered text is set smaller and shifted by this much of its size. */
export const RISE_SIZE = 0.65
export const RISE_SHIFT = 0.35

interface Piece {
  text: string
  run: StyledRun
  /** The size it is drawn at (raised and lowered text is smaller). */
  size: number
  width: number
  space: boolean
}

const fontKey = (font: ResolvedFont): string => JSON.stringify(font.choice)

/** The width of text in a run, set at the run's own size and the horizontal scale. */
function runWidth(run: StyledRun, text: string, size: number, hscale: number): number {
  return textWidth(run.font, text, size) * hscale
}

/** Breaks one paragraph's pieces into lines no wider than `room`; a word wider than that is cut where it runs out. */
function breakPieces(pieces: Piece[], room: number, hscale: number): Piece[][] {
  const lines: Piece[][] = []
  let line: Piece[] = []
  let used = 0
  let pending: Piece | null = null
  for (const piece of pieces) {
    if (piece.space) {
      if (line.length > 0) pending = piece
      continue
    }
    const gap: number = pending ? pending.width : 0
    if (line.length > 0 && used + gap + piece.width > room) {
      lines.push(line)
      line = []
      used = 0
      pending = null
    }
    if (line.length === 0 && piece.width > room) {
      let part = ''
      let width = 0
      for (const letter of Array.from(piece.text)) {
        const w = runWidth(piece.run, letter, piece.size, hscale)
        if (part !== '' && width + w > room) {
          lines.push([{ ...piece, text: part, width }])
          part = ''
          width = 0
        }
        part += letter
        width += w
      }
      line = [{ ...piece, text: part, width }]
      used = width
      continue
    }
    if (pending && line.length > 0) {
      line.push(pending)
      used += pending.width
    }
    pending = null
    line.push(piece)
    used += piece.width
  }
  if (line.length > 0 || lines.length === 0) lines.push(line)
  return lines
}

/**
 * Lays paragraphs of styled runs out in a box: where each stretch of each line starts, so that what the editor shows and what is
 * written to the file break lines in the same places. Returns the lines (with their styled stretches, fonts as indexes into
 * `fonts`) and the fonts they use.
 */
export function layoutRuns(paragraphs: StyledParagraph[], layout: RunsLayout): { lines: LaidLine[]; fonts: ResolvedFont[] } {
  const fonts: ResolvedFont[] = []
  const indexOf = (font: ResolvedFont): number => {
    const key = fontKey(font)
    let at = fonts.findIndex((other) => fontKey(other) === key)
    if (at < 0) {
      fonts.push(font)
      at = fonts.length - 1
    }
    return at
  }
  const lines: LaidLine[] = []
  let baseline = layout.baseline
  let first = true
  paragraphs.forEach((paragraph, paragraphIndex) => {
    const indent = paragraph.list ? paragraph.list.indent : 0
    const room = Math.max(layout.width - indent, 12)
    const pieces: Piece[] = []
    for (const run of paragraph.runs) {
      const size = run.rise !== 0 ? run.size * RISE_SIZE : run.size
      for (const part of run.text.replace(/[\t\r]+/g, ' ').split(/( +)/)) {
        if (part === '') continue
        const space = part[0] === ' '
        const text = space ? ' ' : part
        pieces.push({ text, run, size, width: runWidth(run, text, size, layout.hscale), space })
      }
    }
    // Spaces at either end of a paragraph are not kept.
    while (pieces.length > 0 && pieces[0].space) pieces.shift()
    while (pieces.length > 0 && pieces[pieces.length - 1].space) pieces.pop()
    const broken = breakPieces(pieces, room, layout.hscale)
    broken.forEach((line, lineIndex) => {
      const words = line.filter((piece) => !piece.space)
      const height = Math.max(layout.emptySize, ...line.map((piece) => piece.run.size))
      const sized = line.length > 0 ? Math.max(...line.map((piece) => piece.run.size)) : layout.emptySize
      // The first line sits where it was put; each later line is a line spacing below the one before, by its own size.
      if (first) first = false
      else baseline += layout.ratio * (line.length > 0 ? sized : height)
      if (lineIndex === 0 && paragraphIndex > 0) baseline += layout.spaceAfter
      const used = line.reduce((sum, piece) => sum + piece.width, 0)
      const lastOfParagraph = lineIndex === broken.length - 1
      let offset = layout.align === 'center' ? (room - used) / 2 : layout.align === 'right' ? room - used : 0
      const justified = layout.align === 'justify' && !lastOfParagraph && words.length > 1
      const spaces = line.filter((piece) => piece.space).length
      const extra = justified && spaces > 0 ? (room - used) / spaces : 0
      if (justified) offset = 0
      const lineLeft = layout.left + indent + offset
      const segments: LaidSegment[] = []
      let x = lineLeft
      for (const piece of line) {
        const width = piece.width + (piece.space ? extra : 0)
        const last = segments[segments.length - 1]
        const style = {
          font: indexOf(piece.run.font),
          size: piece.size,
          color: piece.run.color,
          underline: piece.run.underline,
          hscale: layout.hscale,
          rise: piece.run.rise * piece.run.size * RISE_SHIFT
        }
        const same = last && last.font === style.font && last.size === style.size && last.color === style.color && last.underline === style.underline && last.rise === style.rise
        if (same && !justified) {
          last.text += piece.text
          last.width += width
        } else if (!piece.space || !justified) {
          segments.push({ ...style, text: piece.text, x, width })
        }
        x += width
      }
      if (paragraph.list && lineIndex === 0 && line.length > 0) {
        const marker = paragraph.list.marker
        const width = runWidth(marker, marker.text, marker.size, layout.hscale)
        segments.unshift({ text: marker.text, x: layout.left, width, font: indexOf(marker.font), size: marker.size, color: marker.color, underline: false, hscale: layout.hscale, rise: 0 })
      }
      lines.push({ text: line.map((piece) => piece.text).join(''), x: lineLeft, baseline, width: used + extra * spaces, segments })
    })
  })
  return { lines, fonts }
}
