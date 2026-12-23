import { getEngine } from '../engine/pdfiumEngine'
import type { LiveFill, PageRect, PageShape } from '../engine/types'
import type { ToolId, ToolStyle } from '../viewer/markupTools'
import { dataUrlToBytes } from '../viewer/signatures'
import { engineFont, fontMetrics, layoutText, resolveFont } from '../viewer/textFonts'
import { padBox, type DirtyBox } from '../viewer/paint'
import { pushHistory } from './edits'
import { useImageEdit } from './imageedit'
import { repaintPage } from './markup'
import { pageContentChanged } from './pageContent'
import { runChange } from './pages'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

// What Fill & Sign puts on a page. Each piece becomes page content, as it does in Acrobat, not a comment: text and dates are
// ordinary text (Edit finds them as text blocks), a signature or initials is a picture (Edit can move and resize it), and the
// other marks are drawn shapes. Each is one undo step.

const plain = (message: string): string => message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const colorOf = (hex: string): number => parseInt(hex.replace('#', '').slice(0, 6), 16) || 0

async function put(tabId: string, label: string, page: number, make: (source: { data: ArrayBuffer; password: string }) => Promise<ArrayBuffer>): Promise<boolean> {
  if (!guard(tabId, 'forms')) return false
  const info = useWorkspace.getState().documents[tabId]
  if (info?.rotated[page]) {
    useWorkspace.getState().notify('warning', `Page ${page + 1} is rotated, so ${label.toLowerCase()} can’t be added to it yet.`)
    return false
  }
  const error = await runChange(tabId, label, async (before, current) => ({ data: await make({ data: before, password: current.password }), password: current.password }))
  if (error) {
    useWorkspace.getState().notify('error', `Couldn’t ${label.toLowerCase()}. Try again. (${plain(error.message)})`)
    return false
  }
  return true
}

/**
 * Puts Fill & Sign content straight onto the open document: no file is saved, rebuilt and opened again, so it costs what the
 * content costs, not what the file's size costs, and only the part of the page it touches is drawn again. Undo takes it off the page
 * the same way (the history step knows how many page objects went on).
 */
async function putLive(tabId: string, label: string, page: number, fill: LiveFill, box: DirtyBox, prepare?: () => void): Promise<boolean> {
  if (!guard(tabId, 'forms')) return false
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return false
  if (info.rotated[page]) {
    useWorkspace.getState().notify('warning', `Page ${page + 1} is rotated, so ${label.toLowerCase()} can’t be added to it yet.`)
    return false
  }
  if (useWorkspace.getState().views[tabId]?.busy) {
    useWorkspace.getState().notify('error', `Couldn’t ${label.toLowerCase()}. Try again. (Folio is still working on this document. Try again in a moment.)`)
    return false
  }
  try {
    const { added } = await getEngine().fillLive(info.engineId, fill)
    if (added === 0) throw new Error('Nothing was added to the page.')
    pushHistory(tabId, { kind: 'live', page, label, fill, added, box })
    // What reads the page (its text, pictures, objects) reads it again; the picture is drawn again where it changed.
    prepare?.()
    pageContentChanged(info.engineId, page)
    repaintPage(tabId, page, box)
    return true
  } catch (error) {
    useWorkspace.getState().notify('error', `Couldn’t ${label.toLowerCase()}. Try again. (${plain(error instanceof Error ? error.message : String(error))})`)
    return false
  }
}

/** Types text (or a date) onto the page, wrapped to the box it was typed in. */
export function addFillText(tabId: string, page: number, area: { x: number; y: number; width: number }, text: string, style: ToolStyle, label = 'Add text'): Promise<boolean> {
  const font = resolveFont({ family: 'std:Helvetica', bold: false, italic: false }, new Map())
  const size = style.fontSize
  const pitch = size * 1.2
  const metrics = fontMetrics(font)
  // The first baseline, with the line's box starting at the top of the area.
  const baseline = area.y + (pitch - (metrics.ascent + metrics.descent) * size) / 2 + metrics.ascent * size
  const lines = layoutText(text, { font, size, left: area.x, width: area.width, align: 'left', pitch, baseline })
  const left = Math.min(area.x, ...lines.map((line) => line.x))
  const right = Math.max(area.x + area.width, ...lines.map((line) => line.x + line.width))
  const top = Math.min(...lines.map((line) => line.baseline)) - size * 1.2
  const bottom = Math.max(...lines.map((line) => line.baseline)) + size * 0.5
  return putLive(
    tabId,
    label,
    page,
    {
      kind: 'text',
      edits: [
        {
          page,
          remove: [],
          oldAngle: 0,
          angle: 0,
          oldPivot: { x: area.x, y: baseline },
          pivot: { x: area.x, y: baseline },
          lines,
          font: engineFont(font),
          size,
          color: colorOf(style.color),
          underline: false
        }
      ]
    },
    padBox({ x: left, y: top, width: right - left, height: bottom - top }, 6)
  )
}

const circle = (cx: number, cy: number, radius: number, steps = 24): { x: number; y: number }[] =>
  Array.from({ length: steps }, (_unused, i) => ({ x: cx + radius * Math.cos((2 * Math.PI * i) / steps), y: cy + radius * Math.sin((2 * Math.PI * i) / steps) }))

/** A box with rounded corners, as a closed outline. */
function roundedBox(x: number, y: number, width: number, height: number, radius: number): { x: number; y: number }[] {
  const r = Math.min(radius, width / 2, height / 2)
  const corner = (cx: number, cy: number, from: number): { x: number; y: number }[] =>
    Array.from({ length: 7 }, (_unused, i) => ({ x: cx + r * Math.cos(from + (i * Math.PI) / 12), y: cy + r * Math.sin(from + (i * Math.PI) / 12) }))
  return [
    ...corner(x + width - r, y + r, -Math.PI / 2),
    ...corner(x + width - r, y + height - r, 0),
    ...corner(x + r, y + height - r, Math.PI / 2),
    ...corner(x + r, y + r, Math.PI)
  ]
}

/** The drawing of one of the marks, centred on a point. */
export function markShapes(tool: ToolId, at: { x: number; y: number }, style: ToolStyle): PageShape[] {
  const color = colorOf(style.color)
  if (tool === 'fs-check' || tool === 'fs-cross') {
    const size = Math.max(10, style.fontSize + 4)
    const left = at.x - size / 2
    const top = at.y - size / 2
    const p = (u: number, v: number): { x: number; y: number } => ({ x: left + u * size, y: top + v * size })
    const width = Math.max(1.5, size / 8)
    return tool === 'fs-check'
      ? [{ points: [p(0.08, 0.55), p(0.38, 0.88), p(0.94, 0.1)], closed: false, color, width, fill: false }]
      : [
          {
            points: [p(0.12, 0.12), p(0.88, 0.88)],
            subpaths: [[p(0.88, 0.12), p(0.12, 0.88)]],
            closed: false,
            color,
            width,
            fill: false
          }
        ]
  }
  if (tool === 'fs-dot') {
    const diameter = Math.max(5, style.fontSize * 0.6)
    return [{ points: circle(at.x, at.y, diameter / 2), closed: true, color, width: 0.5, fill: true }]
  }
  if (tool === 'fs-rect') {
    const width = Math.max(40, style.fontSize * 6)
    const height = Math.max(16, style.fontSize * 1.8)
    return [{ points: roundedBox(at.x - width / 2, at.y - height / 2, width, height, 4), closed: true, color, width: style.width, fill: false }]
  }
  const length = Math.max(40, style.fontSize * 6)
  return [{ points: [{ x: at.x - length / 2, y: at.y }, { x: at.x + length / 2, y: at.y }], closed: false, color, width: style.width, fill: false }]
}

const MARK_LABEL: Partial<Record<ToolId, string>> = {
  'fs-check': 'Add check mark',
  'fs-cross': 'Add cross mark',
  'fs-dot': 'Add dot',
  'fs-rect': 'Add rectangle',
  'fs-line': 'Add line'
}

/** Draws a check mark, cross, dot, rectangle or line where the page was clicked. */
export async function addFillMark(tabId: string, page: number, tool: ToolId, at: { x: number; y: number }, style: ToolStyle): Promise<boolean> {
  const shapes = markShapes(tool, at, style)
  return putLive(tabId, MARK_LABEL[tool] ?? 'Add mark', page, { kind: 'shapes', page, shapes }, shapesBox(shapes), () => selectNew(tabId, page, shapes))
}

const allPoints = (shapes: PageShape[]): { x: number; y: number }[] => shapes.flatMap((shape) => [...shape.points, ...(shape.subpaths ?? []).flat()])

/** The box round some shapes, with room for their strokes and anti-aliasing. */
function shapesBox(shapes: PageShape[]): DirtyBox {
  const pts = allPoints(shapes)
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const pad = Math.max(...shapes.map((shape) => shape.width)) / 2 + 6
  return { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, width: Math.max(...xs) - Math.min(...xs) + 2 * pad, height: Math.max(...ys) - Math.min(...ys) + 2 * pad }
}

/** The box round some shapes (with room for their strokes), which is how the new piece is found again to be selected. */
function selectNew(tabId: string, page: number, shapes: PageShape[]): void {
  const pts = allPoints(shapes)
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const pad = Math.max(...shapes.map((shape) => shape.width)) / 2
  const rect: PageRect = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, width: Math.max(...xs) - Math.min(...xs) + 2 * pad, height: Math.max(...ys) - Math.min(...ys) + 2 * pad }
  useImageEdit.setState({ pending: { tabId, page, rect, near: true } })
}

/** Puts a signature or initials (a PNG with a clear background) on the page as a picture filling `rect`. */
export async function addSignaturePicture(tabId: string, page: number, rect: PageRect, dataUrl: string, label = 'Add signature'): Promise<boolean> {
  return putLive(
    tabId,
    label,
    page,
    { kind: 'picture', image: { page, rect, data: dataUrlToBytes(dataUrl), format: 'png', tagged: true } },
    padBox(rect, 6),
    () => useImageEdit.setState({ pending: { tabId, page, rect } })
  )
}

/** Takes the picture in `rect` off the page (a signature being cleared or replaced). */
export function removeSignaturePicture(tabId: string, page: number, rect: PageRect): Promise<boolean> {
  return put(tabId, 'Remove signature', page, async (source) => (await getEngine().editImages(source, [{ page, from: rect, to: null }])).data)
}
