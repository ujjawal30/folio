import { PdfAnnotationSubtype } from '@embedpdf/models'
import type { PdfAnnotationObject } from '../engine/types'
import { isMeasurementText } from '../store/measure'

const TEXT_MARKUP = new Set<PdfAnnotationSubtype>([
  PdfAnnotationSubtype.HIGHLIGHT,
  PdfAnnotationSubtype.UNDERLINE,
  PdfAnnotationSubtype.STRIKEOUT,
  PdfAnnotationSubtype.SQUIGGLY
])

const RESIZABLE = new Set<PdfAnnotationSubtype>([
  PdfAnnotationSubtype.SQUARE,
  PdfAnnotationSubtype.CIRCLE,
  PdfAnnotationSubtype.FREETEXT,
  PdfAnnotationSubtype.STAMP,
  PdfAnnotationSubtype.INK,
  PdfAnnotationSubtype.LINE,
  PdfAnnotationSubtype.POLYGON,
  PdfAnnotationSubtype.POLYLINE
])

const STROKE_WIDTH = new Set<PdfAnnotationSubtype>([
  PdfAnnotationSubtype.SQUARE,
  PdfAnnotationSubtype.CIRCLE,
  PdfAnnotationSubtype.LINE,
  PdfAnnotationSubtype.INK
])

type Loose = Record<string, unknown>

export const isTextMarkup = (a: PdfAnnotationObject): boolean => TEXT_MARKUP.has(a.type)

/** Text quads stay on their text, so they cannot be dragged elsewhere. */
export const isMovable = (a: PdfAnnotationObject): boolean =>
  !TEXT_MARKUP.has(a.type) && a.type !== PdfAnnotationSubtype.REDACT

/** A shape from the Measure tool. Stretching it works its readout out again (and moves its label), so the two keep agreeing. */
export const isMeasurement = (a: PdfAnnotationObject): boolean => isMeasurementText(a.contents)

/** The text of the label a measurement shape carries beside it, worked out from what the shape says. */
function measurementLabelText(contents: string): string | null {
  const distance = /^Distance: (.+)$/.exec(contents)
  if (distance) return distance[1]
  const perimeter = /^Perimeter: (.+)$/.exec(contents)
  if (perimeter) return `Perimeter ${perimeter[1]}`
  const area = /^Area: (.+?); perimeter /.exec(contents)
  return area ? `Area ${area[1]}` : null
}

/** The text box labelling a measurement shape: the one on the page saying its readout, nearest the shape. */
export function measurementLabels(shape: PdfAnnotationObject, onPage: PdfAnnotationObject[]): PdfAnnotationObject[] {
  const text = measurementLabelText(shape.contents ?? '')
  if (!text) return []
  const centre = (a: PdfAnnotationObject): { x: number; y: number } => ({ x: a.rect.origin.x + a.rect.size.width / 2, y: a.rect.origin.y + a.rect.size.height / 2 })
  const from = centre(shape)
  const candidates = onPage.filter((a) => a.type === PdfAnnotationSubtype.FREETEXT && a.contents === text)
  candidates.sort((a, b) => Math.hypot(centre(a).x - from.x, centre(a).y - from.y) - Math.hypot(centre(b).x - from.x, centre(b).y - from.y))
  return candidates.slice(0, 1)
}

export const isResizable = (a: PdfAnnotationObject): boolean => RESIZABLE.has(a.type)

export const keepsAspect = (a: PdfAnnotationObject): boolean => a.type === PdfAnnotationSubtype.STAMP

export const hasStrokeWidth = (a: PdfAnnotationObject): boolean => STROKE_WIDTH.has(a.type)

export const hasFontSize = (a: PdfAnnotationObject): boolean => a.type === PdfAnnotationSubtype.FREETEXT

/** The main colour of an annotation, if it has one the user can change. */
export function colorOf(a: PdfAnnotationObject): string | undefined {
  if (a.type === PdfAnnotationSubtype.FREETEXT) return (a as unknown as Loose).fontColor as string
  if (a.type === PdfAnnotationSubtype.STAMP) return undefined
  const loose = a as unknown as Loose
  return (loose.strokeColor as string | undefined) ?? (loose.color as string | undefined)
}

export function withColor(a: PdfAnnotationObject, color: string): PdfAnnotationObject {
  if (a.type === PdfAnnotationSubtype.FREETEXT) return { ...a, fontColor: color } as PdfAnnotationObject
  return { ...a, strokeColor: color } as PdfAnnotationObject
}

export function widthOf(a: PdfAnnotationObject): number {
  const loose = a as unknown as Loose
  return hasFontSize(a) ? (loose.fontSize as number) : ((loose.strokeWidth as number | undefined) ?? 1)
}

export function withWidth(a: PdfAnnotationObject, width: number): PdfAnnotationObject {
  return (hasFontSize(a) ? { ...a, fontSize: width } : { ...a, strokeWidth: width }) as PdfAnnotationObject
}

export function withContents(a: PdfAnnotationObject, contents: string): PdfAnnotationObject {
  return { ...a, contents } as PdfAnnotationObject
}
