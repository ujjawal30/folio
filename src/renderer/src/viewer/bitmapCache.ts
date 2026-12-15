import { forgetDirty } from './paint'

/**
 * A small LRU of rendered page bitmaps so scrolling back to a page is instant.
 * The budget is in pixels (4 bytes each) rather than entries.
 */
const PIXEL_BUDGET = 48_000_000

const cache = new Map<string, ImageBitmap>()
let usedPixels = 0

/** `revision` changes whenever the page is edited, so an old bitmap is never reused. */
export const bitmapKey = (docId: number, page: number, width: number, revision = 0): string =>
  `${docId}:${page}:${width}:${revision}`

export function getCachedBitmap(key: string): ImageBitmap | undefined {
  const bitmap = cache.get(key)
  if (bitmap) {
    cache.delete(key)
    cache.set(key, bitmap)
  }
  return bitmap
}

function drop(key: string, bitmap: ImageBitmap): void {
  cache.delete(key)
  usedPixels -= bitmap.width * bitmap.height
  bitmap.close()
}

export function cacheBitmap(key: string, bitmap: ImageBitmap): void {
  const previous = cache.get(key)
  if (previous) drop(key, previous)
  cache.set(key, bitmap)
  usedPixels += bitmap.width * bitmap.height
  for (const [oldKey, oldBitmap] of cache) {
    if (usedPixels <= PIXEL_BUDGET || oldKey === key) break
    drop(oldKey, oldBitmap)
  }
}

export function evictDocument(docId: number): void {
  forgetDirty(docId)
  const prefix = `${docId}:`
  for (const [key, bitmap] of [...cache]) {
    if (key.startsWith(prefix)) drop(key, bitmap)
  }
}
