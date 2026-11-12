import type { Rect } from '@embedpdf/models'
import { useWorkspace } from '../store/workspace'
import { addAnnotation, addAnnotations } from '../store/edits'
import { inkTextMarkup, rect, redactMark, textMarkup } from './annotationFactory'
import { layerPoint } from './geometry'
import { useRedactSettings, useToolStyles } from './markupTools'

type TextTool = 'highlight' | 'underline' | 'strikeout' | 'squiggly'

/** Merges rectangles that sit on the same line and touch, so a marked line is one quad. */
function mergeLines(rects: Rect[]): Rect[] {
  const sorted = [...rects].sort((a, b) => a.origin.y - b.origin.y || a.origin.x - b.origin.x)
  const merged: Rect[] = []
  for (const next of sorted) {
    const last = merged[merged.length - 1]
    if (last) {
      const overlap =
        Math.min(last.origin.y + last.size.height, next.origin.y + next.size.height) - Math.max(last.origin.y, next.origin.y)
      const sameLine = overlap > 0.5 * Math.min(last.size.height, next.size.height)
      const touching = next.origin.x <= last.origin.x + last.size.width + 2
      if (sameLine && touching) {
        const left = Math.min(last.origin.x, next.origin.x)
        const top = Math.min(last.origin.y, next.origin.y)
        const right = Math.max(last.origin.x + last.size.width, next.origin.x + next.size.width)
        const bottom = Math.max(last.origin.y + last.size.height, next.origin.y + next.size.height)
        merged[merged.length - 1] = rect(left, top, right - left, bottom - top)
        continue
      }
    }
    merged.push(next)
  }
  return merged
}

/** The selected text as rectangles in page points, grouped by page. */
export function selectedTextRects(docId: number): Map<number, Rect[]> {
  const found = new Map<number, Rect[]>()
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed) return found
  const layers = [...document.querySelectorAll<HTMLElement>(`[data-text-layer][data-doc="${docId}"]`)]

  for (let index = 0; index < selection.rangeCount; index++) {
    const pieces = [...selection.getRangeAt(index).getClientRects()].filter((r) => r.width > 1 && r.height > 1)
    for (const layer of layers) {
      const bounds = layer.getBoundingClientRect()
      const page = Number(layer.dataset.page)
      const scale = Number(layer.dataset.scale)
      const turn = Number(layer.closest<HTMLElement>('[data-view-rotation]')?.dataset.viewRotation ?? 0)
      for (const piece of pieces) {
        const left = Math.max(piece.left, bounds.left)
        const top = Math.max(piece.top, bounds.top)
        const right = Math.min(piece.right, bounds.right)
        const bottom = Math.min(piece.bottom, bounds.bottom)
        if (right <= left || bottom <= top) continue
        // Ignore rectangles that mostly lie on another page.
        if ((right - left) * (bottom - top) < 0.6 * piece.width * piece.height) continue
        const list = found.get(page) ?? []
        // A turned view: map two opposite corners back into the page's own directions.
        const a = layerPoint(layer, left, top, turn)
        const b = layerPoint(layer, right, bottom, turn)
        list.push(rect(Math.min(a.x, b.x) / scale, Math.min(a.y, b.y) / scale, Math.abs(a.x - b.x) / scale, Math.abs(a.y - b.y) / scale))
        found.set(page, list)
      }
    }
  }
  for (const [page, list] of found) found.set(page, mergeLines(list))
  return found
}

/** Marks the selected text for redaction (one undoable step, across every page the selection touches). */
export async function applyTextRedaction(tabId: string, captured?: Map<number, Rect[]>): Promise<boolean> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return false
  const byPage = captured ?? selectedTextRects(info.engineId)
  if (byPage.size === 0) return false
  const settings = useRedactSettings.getState().settings
  const items = [...byPage].map(([page, rects]) => ({ page, annotation: redactMark(page, rects, settings) }))
  window.getSelection()?.removeAllRanges()
  return (await addAnnotations(tabId, items, 'Mark text for redaction')) > 0
}

/** Marks up the selected text with the given tool. Resolves to true if anything was marked. */
export async function applyTextMarkup(tabId: string, tool: TextTool, captured?: Map<number, Rect[]>): Promise<boolean> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return false
  const byPage = captured ?? selectedTextRects(info.engineId)
  if (byPage.size === 0) return false
  const style = useToolStyles.getState().styles[tool]
  for (const [page, rects] of byPage) {
    // Underlines and the like are drawn as ink on a turned page, where PDFium would draw them along the wrong axis.
    const annotation =
      info.rotated[page] && tool !== 'highlight' ? inkTextMarkup(tool as 'underline', page, rects, style) : textMarkup(tool, page, rects, style)
    await addAnnotation(tabId, page, annotation)
  }
  window.getSelection()?.removeAllRanges()
  return true
}

/** Highlights the selected text and returns the id of the first highlight, so a comment can be typed on it. */
export async function applyTextComment(tabId: string, captured?: Map<number, Rect[]>): Promise<string | null> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return null
  const byPage = captured ?? selectedTextRects(info.engineId)
  if (byPage.size === 0) return null
  const style = useToolStyles.getState().styles.highlight
  let first: string | null = null
  for (const [page, rects] of byPage) {
    const id = await addAnnotation(tabId, page, textMarkup('highlight', page, rects, style))
    first = first ?? id
  }
  window.getSelection()?.removeAllRanges()
  return first
}

/** Strikes through the selected text and returns the id of the first strikethrough, so the replacement can be typed as a comment on it. */
export async function applyTextReplace(tabId: string, captured?: Map<number, Rect[]>): Promise<string | null> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return null
  const byPage = captured ?? selectedTextRects(info.engineId)
  if (byPage.size === 0) return null
  const style = useToolStyles.getState().styles.strikeout
  let first: string | null = null
  for (const [page, rects] of byPage) {
    const annotation = info.rotated[page] ? inkTextMarkup('strikeout', page, rects, style) : textMarkup('strikeout', page, rects, style)
    const id = await addAnnotation(tabId, page, annotation)
    first = first ?? id
  }
  window.getSelection()?.removeAllRanges()
  return first
}
