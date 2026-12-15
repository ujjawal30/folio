import { create } from 'zustand'

/**
 * Page content that is changed in place (Fill & Sign puts text and marks straight onto the open document) keeps its document id,
 * so what was read from the page earlier (its text, pictures, objects) is out of date without anything saying so. Each page has a
 * version; caches key what they read by it, and layers that read a page depend on it, so they read again.
 */
const useVersions = create<{ versions: Record<string, number> }>(() => ({ versions: {} }))

const keyOf = (docId: number | undefined, page: number): string => `${docId}:${page}`

/** The page's current version, for cache keys. */
export const contentVersion = (docId: number | undefined, page: number): number => useVersions.getState().versions[keyOf(docId, page)] ?? 0

/** The page's version as a hook, for effects that read the page. */
export const usePageContentVersion = (docId: number | undefined, page: number): number => useVersions((s) => s.versions[keyOf(docId, page)] ?? 0)

/** Says that the content of a page changed in place. */
export function pageContentChanged(docId: number, page: number): void {
  useVersions.setState((state) => ({ versions: { ...state.versions, [keyOf(docId, page)]: (state.versions[keyOf(docId, page)] ?? 0) + 1 } }))
}
