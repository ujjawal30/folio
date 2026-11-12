import type { PageObject } from '../engine/types'
import { turnBy } from './frameDrag'

// Telling which object a click is on. A shape that is only outlined can be picked by its line, not by the empty inside, so a
// rectangle drawn round some text never gets in the way of the text.

type Outline = NonNullable<PageObject['outline']>

function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Whether a point is inside the outline (even-odd over all of its pieces, each treated as closed). */
function inside(outline: Outline, x: number, y: number): boolean {
  let hit = false
  for (const piece of outline) {
    const points = piece.points
    const count = points.length / 2
    if (count < 3) continue
    for (let i = 0, j = count - 1; i < count; j = i++) {
      const xi = points[2 * i]
      const yi = points[2 * i + 1]
      const xj = points[2 * j]
      const yj = points[2 * j + 1]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
    }
  }
  return hit
}

function nearLine(outline: Outline, x: number, y: number, reach: number): boolean {
  for (const piece of outline) {
    const points = piece.points
    const count = points.length / 2
    for (let i = 1; i < count; i++) {
      if (distanceToSegment(x, y, points[2 * i - 2], points[2 * i - 1], points[2 * i], points[2 * i + 1]) <= reach) return true
    }
    if (piece.closed && count > 2 && distanceToSegment(x, y, points[2 * count - 2], points[2 * count - 1], points[0], points[1]) <= reach) return true
  }
  return false
}

/** A white or near-white fill that covers (nearly) the whole page is the paper, not something to pick up by clicking. */
export function isBackground(object: PageObject, page: { width: number; height: number }): boolean {
  if (!object.filled || object.kind !== 'path' || object.fill === null) return false
  const light = ((object.fill >> 16) & 255) > 235 && ((object.fill >> 8) & 255) > 235 && (object.fill & 255) > 235
  return light && object.width * object.height >= 0.85 * page.width * page.height
}

/** Whether a point (points on the page) is on the object. `reach` is how near to a line counts as on it (a few screen pixels, in points). */
export function onObject(object: PageObject, x: number, y: number, reach: number): boolean {
  const left = object.x - reach
  const top = object.y - reach
  if (object.angle !== 0) {
    // A turned picture: undo its turn about its middle and look at its box.
    const cx = object.x + object.width / 2
    const cy = object.y + object.height / 2
    const [dx, dy] = turnBy(x - cx, y - cy, -object.angle)
    return Math.abs(dx) <= object.width / 2 + reach && Math.abs(dy) <= object.height / 2 + reach
  }
  if (x < left || y < top || x > object.x + object.width + reach || y > object.y + object.height + reach) return false
  if (object.kind !== 'path') return true
  if (object.outline) {
    if (object.filled && inside(object.outline, x, y)) return true
    if (object.stroked || !object.filled) return nearLine(object.outline, x, y, Math.max(object.strokeWidth / 2, reach))
    return nearLine(object.outline, x, y, reach)
  }
  // No outline kept (a very detailed shape): a filled one counts as its box; a stroked one cannot be clicked, only boxed in.
  return object.filled
}

/** The topmost object under a point, or null. */
export function hitObject(objects: PageObject[], x: number, y: number, reach: number, page: { width: number; height: number }): PageObject | null {
  for (let i = objects.length - 1; i >= 0; i--) {
    const object = objects[i]
    if (isBackground(object, page)) continue
    if (onObject(object, x, y, reach)) return object
  }
  return null
}

/** The objects whose boxes lie wholly inside an area. */
export function objectsInside(objects: PageObject[], area: { x: number; y: number; width: number; height: number }): PageObject[] {
  return objects.filter((object) => object.x >= area.x - 0.5 && object.y >= area.y - 0.5 && object.x + object.width <= area.x + area.width + 0.5 && object.y + object.height <= area.y + area.height + 0.5)
}
