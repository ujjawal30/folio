import { getEngine } from '../engine/pdfiumEngine'
import type { PageSize } from '../engine/types'

/** The part of a page that has something on it, in points from the page's top left. */
export interface ContentBox {
  x: number
  y: number
  width: number
  height: number
}

const MEASURE_WIDTH = 320
/** A pixel counts as content when it is clearly darker than white paper (or see-through). */
const PAPER = 248

/** Finds where a page's content lies by drawing it small and looking for anything that is not blank paper. */
export async function measureContent(docId: number, pageIndex: number, size: PageSize): Promise<ContentBox> {
  const bitmap = await getEngine().renderPage(docId, pageIndex, MEASURE_WIDTH, 2).promise
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0)
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
    let left = width
    let top = height
    let right = -1
    let bottom = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4
        if (data[at] < PAPER || data[at + 1] < PAPER || data[at + 2] < PAPER) {
          if (x < left) left = x
          if (x > right) right = x
          if (y < top) top = y
          if (y > bottom) bottom = y
        }
      }
    }
    // A blank page has no content to fit: use the whole page.
    if (right < 0) return { x: 0, y: 0, width: size.width, height: size.height }
    const perPixel = size.width / width
    const pad = 2
    const x = Math.max(0, (left - pad) * perPixel)
    const y = Math.max(0, (top - pad) * perPixel)
    return {
      x,
      y,
      width: Math.min(size.width - x, (right - left + 1 + 2 * pad) * perPixel),
      height: Math.min(size.height - y, (bottom - top + 1 + 2 * pad) * perPixel)
    }
  } finally {
    bitmap.close()
  }
}
