import type { Position, Rect } from '@embedpdf/models'
import { rect } from './annotationFactory'
import { handleAt } from './Handle'

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

export const MIN_SIZE = 6

export function normalise(a: Position, b: Position): Rect {
  return rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y))
}

/** `original` dragged by a handle of its box, `dx` and `dy` points; optionally keeping its proportions. */
export function resized(original: Rect, handle: Handle, dx: number, dy: number, keepAspect: boolean): Rect {
  let left = original.origin.x
  let top = original.origin.y
  let right = left + original.size.width
  let bottom = top + original.size.height
  if (handle.includes('w')) left += dx
  if (handle.includes('e')) right += dx
  if (handle.includes('n')) top += dy
  if (handle.includes('s')) bottom += dy
  if (keepAspect && original.size.height > 0) {
    const ratio = original.size.width / original.size.height
    const width = Math.max(MIN_SIZE, right - left)
    const height = width / ratio
    if (handle.includes('n')) top = bottom - height
    else bottom = top + height
    if (handle.includes('w')) left = right - width
    else right = left + width
  }
  if (right - left < MIN_SIZE) {
    if (handle.includes('w')) left = right - MIN_SIZE
    else right = left + MIN_SIZE
  }
  if (bottom - top < MIN_SIZE) {
    if (handle.includes('n')) top = bottom - MIN_SIZE
    else bottom = top + MIN_SIZE
  }
  return rect(left, top, right - left, bottom - top)
}

/** `point` moved to the nearest 45° direction from `from`, for drawing straight lines with Shift held. */
export function ortho(from: Position, point: Position): Position {
  const dx = point.x - from.x
  const dy = point.y - from.y
  const step = Math.PI / 4
  const angle = Math.round(Math.atan2(dy, dx) / step) * step
  const length = Math.hypot(dx, dy)
  return { x: from.x + length * Math.cos(angle), y: from.y + length * Math.sin(angle) }
}

export const handlePosition = (handle: Handle): { left: string; top: string } =>
  handleAt(handle.includes('w') ? 0 : handle.includes('e') ? 1 : 0.5, handle.includes('n') ? 0 : handle.includes('s') ? 1 : 0.5)

export const handleCursor: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize'
}

/**
 * Where a screen point falls on a page layer, in unrotated CSS pixels from the page's top left. The page may
 * be turned by the view's rotation (a CSS transform), which the layer's bounding box does not undo.
 */
export function layerPoint(layer: HTMLElement, clientX: number, clientY: number, turn: number): { x: number; y: number } {
  const bounds = layer.getBoundingClientRect()
  const vx = clientX - bounds.left
  const vy = clientY - bounds.top
  const width = layer.offsetWidth
  const height = layer.offsetHeight
  switch (turn) {
    case 90:
      return { x: vy, y: height - vx }
    case 180:
      return { x: width - vx, y: height - vy }
    case 270:
      return { x: width - vy, y: vx }
    default:
      return { x: vx, y: vy }
  }
}
