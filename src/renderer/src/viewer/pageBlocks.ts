import { getEngine } from '../engine/pdfiumEngine'
import type { PageRect, TextBlock } from '../engine/types'
import { contentVersion } from '../store/pageContent'
import { corners } from './affine'

// Blocks are read once per page and kept until the document is replaced (a new document id).
const cache = new Map<string, Promise<TextBlock[]>>()

export function loadBlocks(docId: number, page: number): Promise<TextBlock[]> {
  const key = `${docId}:${page}:${contentVersion(docId, page)}`
  const hit = cache.get(key)
  if (hit) return hit
  const promise = getEngine().getTextBlocks(docId, page)
  promise.catch(() => cache.delete(key))
  cache.set(key, promise)
  if (cache.size > 100) cache.delete(cache.keys().next().value as string)
  return promise
}

/** Whether two blocks are the same one (the engine rounds a little differently each time it reads a page). */
export const sameBlock = (a: TextBlock, b: TextBlock): boolean => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && a.lines.length === b.lines.length

/** The box a block fills on the page. A turned block's numbers describe it level, so its box is that of its turned corners. */
export function blockBox(block: TextBlock): PageRect {
  if (block.angle === 0) return { x: block.x, y: block.y, width: block.width, height: block.height }
  const pivot = { x: block.x, y: block.lines[0].baseline }
  const turned = corners({ x: block.x, y: block.y, width: block.width, height: block.height }).map(([x, y]) => {
    const radians = (block.angle * Math.PI) / 180
    const dx = x - pivot.x
    const dy = y - pivot.y
    return [pivot.x + dx * Math.cos(radians) - dy * Math.sin(radians), pivot.y + dx * Math.sin(radians) + dy * Math.cos(radians)]
  })
  const xs = turned.map((corner) => corner[0])
  const ys = turned.map((corner) => corner[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}
