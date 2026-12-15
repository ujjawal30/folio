import { create } from 'zustand'

/**
 * What an edit touched on a page, and which version of the page has reached the screen. An edit says where it changed the page,
 * so the canvas can draw only that part again instead of the whole page; and what was just committed (a ghost, see ghosts.tsx)
 * stays on screen until the page that shows it has been drawn.
 */

/** A box on a page in points from its top-left corner, in the page as it is shown. */
export interface DirtyBox {
  x: number
  y: number
  width: number
  height: number
}

export const boxOf = (rect: { origin: { x: number; y: number }; size: { width: number; height: number } }): DirtyBox => ({
  x: rect.origin.x,
  y: rect.origin.y,
  width: rect.size.width,
  height: rect.size.height
})

export function unionBoxes(boxes: (DirtyBox | null)[]): DirtyBox | null {
  const real = boxes.filter((box): box is DirtyBox => box !== null)
  if (real.length === 0 || real.length !== boxes.length) return null
  const left = Math.min(...real.map((b) => b.x))
  const top = Math.min(...real.map((b) => b.y))
  const right = Math.max(...real.map((b) => b.x + b.width))
  const bottom = Math.max(...real.map((b) => b.y + b.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/** The box with room round it: strokes, line ends and anti-aliasing reach past an annotation's own rectangle. */
export function padBox(box: DirtyBox, pad: number): DirtyBox {
  return { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad }
}

interface Entry {
  revision: number
  /** Null when the whole page changed (or it is not known where). */
  box: DirtyBox | null
}

const history = new Map<string, Entry[]>()
const MAX_ENTRIES = 60

const keyOf = (docId: number, page: number): string => `${docId}:${page}`

/** Records that `revision` of a page differs from the one before it inside `box` (null: anywhere). */
export function recordDirty(docId: number, page: number, revision: number, box: DirtyBox | null): void {
  const key = keyOf(docId, page)
  const entries = history.get(key) ?? []
  entries.push({ revision, box })
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES)
  history.set(key, entries)
}

/**
 * Where the page differs between revision `from` (what a canvas shows) and `to` (what it should show), or null when that is not
 * known exactly (an edit did not say, or the record has been trimmed) and the whole page must be drawn again.
 */
export function dirtySince(docId: number, page: number, from: number, to: number): DirtyBox | null {
  const entries = (history.get(keyOf(docId, page)) ?? []).filter((entry) => entry.revision > from && entry.revision <= to)
  const revisions = new Set(entries.map((entry) => entry.revision))
  for (let revision = from + 1; revision <= to; revision++) if (!revisions.has(revision)) return null
  return unionBoxes(entries.map((entry) => entry.box))
}

export function forgetDirty(docId: number): void {
  const prefix = `${docId}:`
  for (const key of [...history.keys()]) if (key.startsWith(prefix)) history.delete(key)
}

/** The newest revision of each page that the main view has drawn. */
export const usePainted = create<{ byPage: Record<string, number> }>(() => ({ byPage: {} }))

export function markPainted(docId: number, page: number, revision: number): void {
  const key = keyOf(docId, page)
  if ((usePainted.getState().byPage[key] ?? -1) >= revision) return
  usePainted.setState((state) => ({ byPage: { ...state.byPage, [key]: revision } }))
}

export const usePaintedRevision = (docId: number | undefined, page: number): number => usePainted((s) => s.byPage[keyOf(docId ?? -1, page)] ?? -1)
