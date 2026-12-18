export interface PaperBox {
  x: number
  y: number
  width: number
  height: number
}

/** How far outside the box (in layer pixels) to look, so the glyphs of the text itself are never sampled. */
const REACH = 5

/**
 * The colour of the page just around a box: what a cover over the box has to match to be invisible.
 * The box and `layerWidth` are in the layer's CSS pixels (the layer spans the page); the canvas may hold more pixels than that.
 * Returns the commonest colour in a ring around the box, or null when the ring is off the canvas or unreadable.
 */
export function paperAround(canvas: HTMLCanvasElement, box: PaperBox, layerWidth: number): string | null {
  if (!canvas.width || !canvas.height || layerWidth <= 0) return null
  const context = canvas.getContext('2d')
  if (!context) return null
  const ratio = canvas.width / layerWidth
  const left = Math.round((box.x - REACH) * ratio)
  const top = Math.round((box.y - REACH) * ratio)
  const right = Math.round((box.x + box.width + REACH) * ratio)
  const bottom = Math.round((box.y + box.height + REACH) * ratio)
  const strips: Array<[number, number, number, number]> = [
    [left, top, right - left + 1, 1],
    [left, bottom, right - left + 1, 1],
    [left, top, 1, bottom - top + 1],
    [right, top, 1, bottom - top + 1]
  ]
  // Colours grouped to 4 bits a channel, so a smooth gradient or dithering still counts as one colour.
  const groups = new Map<number, { count: number; r: number; g: number; b: number }>()
  try {
    for (const [sx, sy, sw, sh] of strips) {
      const x0 = Math.max(0, sx)
      const y0 = Math.max(0, sy)
      const x1 = Math.min(canvas.width, sx + sw)
      const y1 = Math.min(canvas.height, sy + sh)
      if (x1 <= x0 || y1 <= y0) continue
      const { data } = context.getImageData(x0, y0, x1 - x0, y1 - y0)
      for (let at = 0; at < data.length; at += 4) {
        if (data[at + 3] < 255) continue
        const key = ((data[at] >> 4) << 8) | ((data[at + 1] >> 4) << 4) | (data[at + 2] >> 4)
        const group = groups.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
        group.count++
        group.r += data[at]
        group.g += data[at + 1]
        group.b += data[at + 2]
        groups.set(key, group)
      }
    }
  } catch {
    return null
  }
  let best: { count: number; r: number; g: number; b: number } | null = null
  for (const group of groups.values()) if (!best || group.count > best.count) best = group
  if (!best) return null
  return `rgb(${Math.round(best.r / best.count)}, ${Math.round(best.g / best.count)}, ${Math.round(best.b / best.count)})`
}
