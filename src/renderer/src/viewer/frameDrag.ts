import type { Box, Frame } from './affine'

// Dragging the handles of a frame (a picture, a shape or a group of them): where the frame ends up.

export const MIN_SIZE = 8

export type Grip = 'move' | 'rotate' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export const GRIPS: { grip: Exclude<Grip, 'move' | 'rotate'>; x: number; y: number; cursor: string }[] = [
  { grip: 'nw', x: 0, y: 0, cursor: 'nwse-resize' },
  { grip: 'n', x: 0.5, y: 0, cursor: 'ns-resize' },
  { grip: 'ne', x: 1, y: 0, cursor: 'nesw-resize' },
  { grip: 'e', x: 1, y: 0.5, cursor: 'ew-resize' },
  { grip: 'se', x: 1, y: 1, cursor: 'nwse-resize' },
  { grip: 's', x: 0.5, y: 1, cursor: 'ns-resize' },
  { grip: 'sw', x: 0, y: 1, cursor: 'nesw-resize' },
  { grip: 'w', x: 0, y: 0.5, cursor: 'ew-resize' }
]

/** A vector turned by degrees clockwise on the screen (y points down). */
export const turnBy = (x: number, y: number, degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180
  return [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)]
}

/** The box after dragging by (dx, dy) points. With `keepRatio` a corner scales both sides by the same factor; edges stretch one side. */
export function dragged(grip: Grip, start: Box, dx: number, dy: number, pageWidth: number, pageHeight: number, keepRatio: boolean): Box {
  if (grip === 'move') return { ...start, x: Math.min(Math.max(start.x + dx, -start.width + 16), pageWidth - 16), y: Math.min(Math.max(start.y + dy, -start.height + 16), pageHeight - 16) }
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height
  if (grip.includes('w')) left = Math.min(left + dx, right - MIN_SIZE)
  if (grip.includes('e')) right = Math.max(right + dx, left + MIN_SIZE)
  if (grip.includes('n')) top = Math.min(top + dy, bottom - MIN_SIZE)
  if (grip.includes('s')) bottom = Math.max(bottom + dy, top + MIN_SIZE)
  if (grip.length === 2 && keepRatio) {
    const ratio = start.width / Math.max(start.height, 1e-6)
    // Whichever side was dragged further sets the new size.
    const factor = Math.max((right - left) / Math.max(start.width, 1e-6), (bottom - top) / Math.max(start.height, 1e-6))
    const width = Math.max(MIN_SIZE, start.width * factor)
    const height = width / ratio
    if (grip.includes('w')) left = right - width
    else right = left + width
    if (grip.includes('n')) top = bottom - height
    else bottom = top + height
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * The frame after dragging by (dx, dy) points. A turned frame is resized in its own directions, about the opposite edge or
 * corner, which is where its middle moves to.
 */
export function draggedFrame(grip: Grip, start: Frame, dx: number, dy: number, pageWidth: number, pageHeight: number, keepRatio: boolean): Frame {
  const angle = start.angle ?? 0
  if (grip === 'move' || grip === 'rotate') return { ...dragged('move', start, dx, dy, pageWidth, pageHeight, keepRatio), angle }
  const [lx, ly] = turnBy(dx, dy, -angle)
  const local = dragged(grip, { x: 0, y: 0, width: start.width, height: start.height }, lx, ly, pageWidth, pageHeight, keepRatio)
  const [sx, sy] = turnBy(local.x + local.width / 2 - start.width / 2, local.y + local.height / 2 - start.height / 2, angle)
  const cx = start.x + start.width / 2 + sx
  const cy = start.y + start.height / 2 + sy
  return { x: cx - local.width / 2, y: cy - local.height / 2, width: local.width, height: local.height, angle }
}
