import {
  PdfAnnotationBorderStyle,
  PdfAnnotationLineEnding,
  PdfAnnotationName,
  PdfAnnotationSubtype,
  PdfStandardFont,
  PdfTextAlignment,
  PdfVerticalAlignment,
  type Position,
  type Rect
} from '@embedpdf/models'
import type { PdfAnnotationObject } from '../engine/types'
import { newAnnotationBase } from '../store/edits'
import { readMeasurement, type MeasureKind, type MeasureScale } from '../store/measure'
import type { RedactSettings, StampName, ToolId, ToolStyle } from './markupTools'

type Base = ReturnType<typeof newAnnotationBase>

export const NOTE_SIZE = 24

export const rect = (x: number, y: number, width: number, height: number): Rect => ({
  origin: { x, y },
  size: { width, height }
})

export function unionRect(rects: Rect[]): Rect {
  const left = Math.min(...rects.map((r) => r.origin.x))
  const top = Math.min(...rects.map((r) => r.origin.y))
  const right = Math.max(...rects.map((r) => r.origin.x + r.size.width))
  const bottom = Math.max(...rects.map((r) => r.origin.y + r.size.height))
  return rect(left, top, right - left, bottom - top)
}

function boundsOf(points: Position[], pad: number): Rect {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const left = Math.min(...xs) - pad
  const top = Math.min(...ys) - pad
  return rect(left, top, Math.max(...xs) + pad - left, Math.max(...ys) + pad - top)
}

const TEXT_MARKUP_TYPES = {
  highlight: PdfAnnotationSubtype.HIGHLIGHT,
  underline: PdfAnnotationSubtype.UNDERLINE,
  strikeout: PdfAnnotationSubtype.STRIKEOUT,
  squiggly: PdfAnnotationSubtype.SQUIGGLY
} as const

/** Highlight, underline, strike-through or squiggly line over rectangles of selected text. */
export function textMarkup(
  tool: 'highlight' | 'underline' | 'strikeout' | 'squiggly',
  page: number,
  rects: Rect[],
  style: ToolStyle
): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: TEXT_MARKUP_TYPES[tool],
    rect: unionRect(rects),
    segmentRects: rects,
    strokeColor: style.color,
    opacity: style.opacity
  } as PdfAnnotationObject
}

/**
 * Underline, strike-through or squiggly line drawn as ink over rectangles of displayed text. PDFium draws the
 * real text-markup kinds along the page's own axes, so on a turned page they come out wrong; strokes drawn
 * in displayed space look the same on every page.
 */
export function inkTextMarkup(
  tool: 'underline' | 'strikeout' | 'squiggly',
  page: number,
  rects: Rect[],
  style: ToolStyle
): PdfAnnotationObject {
  const strokes = rects.map((r) => {
    const left = r.origin.x
    const right = r.origin.x + r.size.width
    const bottom = r.origin.y + r.size.height
    if (tool === 'strikeout') {
      const y = r.origin.y + r.size.height * 0.55
      return { points: [{ x: left, y }, { x: right, y }] }
    }
    if (tool === 'underline') return { points: [{ x: left, y: bottom - 0.5 }, { x: right, y: bottom - 0.5 }] }
    const points: Position[] = []
    const step = 2.5
    for (let x = left, up = false; x <= right + step; x += step, up = !up) {
      points.push({ x: Math.min(x, right), y: bottom - 0.5 - (up ? 1.6 : 0) })
    }
    return { points }
  })
  const all = strokes.flatMap((s) => s.points)
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.INK,
    rect: boundsOf(all, style.width / 2 + 1),
    inkList: strokes,
    strokeColor: style.color,
    opacity: 1,
    strokeWidth: style.width
  } as PdfAnnotationObject
}

/** True when white text reads better than black on this fill. */
const isDark = (hex: string): boolean => {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  const luminance = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)
  return luminance < 140
}

/** A mark that, once applied, removes what lies under `rects` and paints them with the fill. */
export function redactMark(page: number, rects: Rect[], settings: RedactSettings): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.REDACT,
    rect: unionRect(rects),
    segmentRects: rects,
    color: settings.fill,
    strokeColor: '#E81123',
    overlayText: settings.overlayText,
    overlayColor: isDark(settings.fill) ? '#FFFFFF' : '#000000',
    fontFamily: PdfStandardFont.Helvetica,
    fontSize: 10,
    textAlign: PdfTextAlignment.Center,
    opacity: 1
  } as PdfAnnotationObject
}

export function noteAnnotation(page: number, at: Position, style: ToolStyle): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.TEXT,
    rect: rect(at.x, at.y, NOTE_SIZE, NOTE_SIZE),
    contents: '',
    strokeColor: style.color,
    opacity: 1,
    name: PdfAnnotationName.Comment
  } as PdfAnnotationObject
}

export function freeText(
  page: number,
  area: Rect,
  contents: string,
  style: ToolStyle,
  font: PdfStandardFont = PdfStandardFont.Helvetica
): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.FREETEXT,
    rect: area,
    contents,
    fontFamily: font,
    fontSize: style.fontSize,
    fontColor: style.color,
    textAlign: PdfTextAlignment.Left,
    verticalAlign: PdfVerticalAlignment.Top,
    opacity: 1
  } as PdfAnnotationObject
}

/**
 * A check mark or cross drawn as ink strokes centred on `at`. Strokes are used instead of a
 * font glyph so the mark looks the same in every PDF viewer.
 */
export function symbol(page: number, at: Position, kind: 'check' | 'cross', style: ToolStyle): PdfAnnotationObject {
  const size = Math.max(10, style.fontSize + 4)
  const left = at.x - size / 2
  const top = at.y - size / 2
  const p = (u: number, v: number): Position => ({ x: left + u * size, y: top + v * size })
  const strokes =
    kind === 'check'
      ? [{ points: [p(0.08, 0.55), p(0.38, 0.88), p(0.94, 0.1)] }]
      : [{ points: [p(0.12, 0.12), p(0.88, 0.88)] }, { points: [p(0.88, 0.12), p(0.12, 0.88)] }]
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.INK,
    rect: rect(left, top, size, size),
    inkList: strokes,
    strokeColor: style.color,
    opacity: 1,
    strokeWidth: Math.max(1.5, size / 8)
  } as PdfAnnotationObject
}

/** A filled dot, as Fill & Sign puts beside a line of text; its size follows the tool's text size. */
export function dotMark(page: number, at: Position, style: ToolStyle): PdfAnnotationObject {
  const size = Math.max(5, style.fontSize * 0.6)
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.CIRCLE,
    rect: rect(at.x - size / 2, at.y - size / 2, size, size),
    color: style.color,
    opacity: 1,
    strokeWidth: 0.5,
    strokeColor: style.color,
    strokeStyle: PdfAnnotationBorderStyle.SOLID,
    flags: ['print']
  } as PdfAnnotationObject
}

/** An outline box to put round something on the page. */
export function boxMark(page: number, at: Position, style: ToolStyle): PdfAnnotationObject {
  const width = Math.max(40, style.fontSize * 6)
  const height = Math.max(16, style.fontSize * 1.8)
  return shape('rectangle', page, rect(at.x - width / 2, at.y - height / 2, width, height), { ...style, width: style.width })
}

/** A short horizontal line, for a signature line or striking something out. */
export function ruleMark(page: number, at: Position, style: ToolStyle): PdfAnnotationObject {
  const length = Math.max(40, style.fontSize * 6)
  return lineAnnotation('line', page, { x: at.x - length / 2, y: at.y }, { x: at.x + length / 2, y: at.y }, style)
}

export function shape(
  tool: 'rectangle' | 'ellipse',
  page: number,
  area: Rect,
  style: ToolStyle
): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: tool === 'rectangle' ? PdfAnnotationSubtype.SQUARE : PdfAnnotationSubtype.CIRCLE,
    rect: area,
    color: 'transparent',
    opacity: style.opacity,
    strokeWidth: style.width,
    strokeColor: style.color,
    strokeStyle: PdfAnnotationBorderStyle.SOLID,
    flags: ['print']
  } as PdfAnnotationObject
}

export function lineAnnotation(
  tool: 'line' | 'arrow',
  page: number,
  start: Position,
  end: Position,
  style: ToolStyle
): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.LINE,
    rect: boundsOf([start, end], style.width / 2 + (tool === 'arrow' ? style.width * 4 : 1)),
    linePoints: { start, end },
    lineEndings: {
      start: PdfAnnotationLineEnding.None,
      end: tool === 'arrow' ? PdfAnnotationLineEnding.OpenArrow : PdfAnnotationLineEnding.None
    },
    color: 'transparent',
    opacity: style.opacity,
    strokeWidth: style.width,
    strokeColor: style.color,
    strokeStyle: PdfAnnotationBorderStyle.SOLID
  } as PdfAnnotationObject
}

/**
 * The two annotations that make one measurement: the drawn shape (a line, or a closed outline)
 * carrying the readout as its contents, and a text box beside it showing the readout on the page.
 */
export function measurementAnnotations(
  kind: MeasureKind,
  page: number,
  points: Position[],
  scale: MeasureScale,
  style: ToolStyle
): { shape: PdfAnnotationObject; label: PdfAnnotationObject; text: string } {
  const reading = readMeasurement(kind, points, scale)
  const common = {
    color: 'transparent',
    opacity: style.opacity,
    strokeWidth: style.width,
    strokeColor: style.color,
    strokeStyle: PdfAnnotationBorderStyle.SOLID,
    contents: reading.contents
  }
  const shapeObject =
    kind === 'distance'
      ? {
          ...newAnnotationBase(page),
          ...common,
          type: PdfAnnotationSubtype.LINE,
          rect: boundsOf(points, style.width / 2 + 1),
          linePoints: { start: points[0], end: points[1] },
          // Plain ends: arrowheads on both ends rendered with a stray tick beside the end one.
          lineEndings: { start: PdfAnnotationLineEnding.None, end: PdfAnnotationLineEnding.None }
        }
      : {
          ...newAnnotationBase(page),
          ...common,
          type: PdfAnnotationSubtype.POLYGON,
          rect: boundsOf(points, style.width / 2 + 1),
          vertices: points
        }

  const text = kind === 'distance' ? reading.text : `${kind === 'area' ? 'Area' : 'Perimeter'} ${reading.text}`
  const width = Math.ceil(text.length * style.fontSize * 0.58 + 8)
  const height = Math.ceil(style.fontSize * 1.5)
  const bounds = boundsOf(points, 0)
  const middle =
    kind === 'distance'
      ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 - height / 2 - 3 }
      : { x: bounds.origin.x + bounds.size.width / 2, y: bounds.origin.y + bounds.size.height / 2 }
  const label = {
    ...freeText(page, rect(middle.x - width / 2, middle.y - height / 2, width, height), text, style),
    textAlign: PdfTextAlignment.Center
  } as PdfAnnotationObject
  return { shape: shapeObject as unknown as PdfAnnotationObject, label, text }
}

export function ink(page: number, points: Position[], style: ToolStyle): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.INK,
    rect: boundsOf(points, style.width / 2 + 1),
    inkList: [{ points }],
    strokeColor: style.color,
    opacity: style.opacity,
    strokeWidth: style.width
  } as PdfAnnotationObject
}

export function stampAnnotation(page: number, area: Rect, name?: PdfAnnotationName): PdfAnnotationObject {
  return {
    ...newAnnotationBase(page),
    type: PdfAnnotationSubtype.STAMP,
    rect: area,
    ...(name === undefined ? {} : { name })
  } as PdfAnnotationObject
}

/**
 * Moves and/or resizes an annotation to `to`, mapping every point it carries
 * (text quads, ink strokes, line ends) proportionally.
 */
/** The box of a line annotation whose ends are `start` and `end`, with room for its width and an arrow head. */
export function lineBounds(annotation: PdfAnnotationObject, start: Position, end: Position): Rect {
  const width = (annotation as unknown as { strokeWidth?: number }).strokeWidth ?? 2
  const arrow = (annotation as unknown as { lineEndings?: { end?: unknown } }).lineEndings?.end !== PdfAnnotationLineEnding.None
  return boundsOf([start, end], width / 2 + (arrow ? width * 4 : 1))
}

export function reshapeAnnotation(annotation: PdfAnnotationObject, to: Rect): PdfAnnotationObject {
  const from = annotation.rect
  const scaleX = from.size.width > 0 ? to.size.width / from.size.width : 1
  const scaleY = from.size.height > 0 ? to.size.height / from.size.height : 1
  const point = (p: Position): Position => ({
    x: to.origin.x + (p.x - from.origin.x) * scaleX,
    y: to.origin.y + (p.y - from.origin.y) * scaleY
  })
  const box = (r: Rect): Rect => ({
    origin: point(r.origin),
    size: { width: r.size.width * scaleX, height: r.size.height * scaleY }
  })

  const next: Record<string, unknown> = { ...annotation, rect: to }
  if ('segmentRects' in annotation && Array.isArray(annotation.segmentRects)) {
    next.segmentRects = annotation.segmentRects.map(box)
  }
  if ('inkList' in annotation && Array.isArray(annotation.inkList)) {
    next.inkList = annotation.inkList.map((stroke) => ({ points: stroke.points.map(point) }))
  }
  if ('linePoints' in annotation && annotation.linePoints) {
    next.linePoints = { start: point(annotation.linePoints.start), end: point(annotation.linePoints.end) }
  }
  if ('vertices' in annotation && Array.isArray(annotation.vertices)) {
    next.vertices = annotation.vertices.map(point)
  }
  return next as unknown as PdfAnnotationObject
}

/** Draws a rubber-stamp style label to a transparent PNG. */
export async function renderStamp(name: StampName): Promise<{ data: ArrayBuffer; width: number; height: number }> {
  const green = name === 'APPROVED' || name === 'COMPLETED'
  const color = green ? '#107C10' : name === 'FOR COMMENT' ? '#0F6CBD' : '#C50F1F'
  const fontSize = 64
  const padding = 22
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = `bold ${fontSize}px Arial, sans-serif`
  const width = Math.ceil(measure.measureText(name).width) + padding * 2 + 12
  const height = fontSize + padding * 2

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.roundRect(6, 6, width - 12, height - 12, 14)
  ctx.stroke()
  ctx.font = `bold ${fontSize}px Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, width / 2, height / 2 + 3)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not draw the stamp.')
  return { data: await blob.arrayBuffer(), width, height }
}

export const toolAnnotationName: Partial<Record<ToolId, string>> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikeout: 'Strikethrough',
  squiggly: 'Squiggly underline',
  'redact-text': 'Redaction',
  'redact-area': 'Redaction',
  note: 'Note',
  textbox: 'Text box',
  pen: 'Drawing',
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  arrow: 'Arrow',
  stamp: 'Stamp',
  'fs-text': 'Text',
  'fs-check': 'Check mark',
  'fs-cross': 'Cross',
  'fs-date': 'Date',
  'fs-signature': 'Signature',
  'fs-initials': 'Initials',
  'fs-dot': 'Dot',
  'fs-rect': 'Rectangle',
  'fs-line': 'Line'
}

export function annotationLabel(annotation: PdfAnnotationObject): string {
  switch (annotation.type) {
    case PdfAnnotationSubtype.HIGHLIGHT:
      return 'Highlight'
    case PdfAnnotationSubtype.UNDERLINE:
      return 'Underline'
    case PdfAnnotationSubtype.STRIKEOUT:
      return 'Strikethrough'
    case PdfAnnotationSubtype.SQUIGGLY:
      return 'Squiggly underline'
    case PdfAnnotationSubtype.TEXT:
      return 'Note'
    case PdfAnnotationSubtype.FREETEXT:
      return 'Text box'
    case PdfAnnotationSubtype.INK:
      return 'Drawing'
    case PdfAnnotationSubtype.SQUARE:
      return 'Rectangle'
    case PdfAnnotationSubtype.CIRCLE:
      return 'Ellipse'
    case PdfAnnotationSubtype.LINE:
      return 'Line'
    case PdfAnnotationSubtype.STAMP:
      return 'Stamp'
    case PdfAnnotationSubtype.POLYGON:
      return 'Polygon'
    case PdfAnnotationSubtype.POLYLINE:
      return 'Polyline'
    case PdfAnnotationSubtype.CARET:
      return 'Caret'
    case PdfAnnotationSubtype.REDACT:
      return 'Redaction'
    case PdfAnnotationSubtype.FILEATTACHMENT:
      return 'Attachment'
    default:
      return 'Annotation'
  }
}
