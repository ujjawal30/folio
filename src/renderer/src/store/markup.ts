import { create } from 'zustand'
import { PdfAnnotationSubtype } from '@embedpdf/models'
import { getEngine } from '../engine/pdfiumEngine'
import type { ImageEdit, LiveFill, PdfAnnotationObject, PdfWidgetAnnoObject } from '../engine/types'
import { useWorkspace } from './workspace'
import { recordDirty, type DirtyBox } from '../viewer/paint'

/** Annotation kinds shown to the user. Links, popups and form widgets are managed elsewhere. */
const HIDDEN_TYPES = new Set<PdfAnnotationSubtype>([
  PdfAnnotationSubtype.POPUP,
  PdfAnnotationSubtype.LINK,
  PdfAnnotationSubtype.WIDGET
])

export interface PageMarkup {
  annotations: PdfAnnotationObject[]
  widgets: PdfWidgetAnnoObject[]
}

export type HistoryOp =
  | { kind: 'create'; page: number; annotation: PdfAnnotationObject; context?: unknown }
  | { kind: 'remove'; page: number; annotation: PdfAnnotationObject; context?: unknown; undoable: boolean }
  | { kind: 'update'; page: number; before: PdfAnnotationObject; after: PdfAnnotationObject }
  | { kind: 'form'; page: number; widgetId: string; before: unknown; after: unknown }
  /**
   * A change to the page structure. `before` holds the whole file as it was, so undoing
   * reloads it; undoing swaps in the file as it was just before, which makes redo the same step.
   */
  | { kind: 'structure'; page: number; label: string; before: ArrayBuffer; password?: string }
  /**
   * Fill & Sign content put straight onto the open document. Undoing takes the last `added` page objects off the page; redoing puts
   * `fill` on again. `box` is where on the page it sits, so only that part is drawn again.
   */
  | { kind: 'live'; page: number; label: string; fill: LiveFill; added: number; box: DirtyBox }
  /** A picture moved, resized or turned in place: `forward` does it, `back` undoes it. `box` is the part of the page it touched. */
  | { kind: 'picture'; page: number; label: string; forward: ImageEdit; back: ImageEdit; box: DirtyBox }
  /** Several steps that are undone and redone together, such as marking every match of a search. */
  | { kind: 'group'; page: number; label: string; ops: HistoryOp[] }

export interface DocMarkup {
  pages: Record<number, PageMarkup>
  /** Bumped whenever a page changes, so its bitmap is rendered again. */
  revisions: Record<number, number>
  /** True once every page's annotations and fields have been read. */
  complete: boolean
  undo: HistoryOp[]
  redo: HistoryOp[]
  selectedId: string | null
  /** Annotation being edited in place (free text or note). */
  editingId: string | null
  dirty: boolean
}

interface MarkupStore {
  docs: Record<string, DocMarkup>
  patch(tabId: string, patch: Partial<DocMarkup>): void
  setPage(tabId: string, page: number, markup: PageMarkup, bumpRevision: boolean): void
  drop(tabId: string): void
}

const emptyDoc = (): DocMarkup => ({
  pages: {},
  revisions: {},
  complete: false,
  undo: [],
  redo: [],
  selectedId: null,
  editingId: null,
  dirty: false
})

export const useMarkup = create<MarkupStore>((set) => ({
  docs: {},
  patch: (tabId, patch) =>
    set((state) => ({ docs: { ...state.docs, [tabId]: { ...(state.docs[tabId] ?? emptyDoc()), ...patch } } })),
  setPage: (tabId, page, markup, bumpRevision) =>
    set((state) => {
      const doc = state.docs[tabId] ?? emptyDoc()
      return {
        docs: {
          ...state.docs,
          [tabId]: {
            ...doc,
            pages: { ...doc.pages, [page]: markup },
            revisions: bumpRevision
              ? { ...doc.revisions, [page]: (doc.revisions[page] ?? 0) + 1 }
              : doc.revisions
          }
        }
      }
    }),
  drop: (tabId) =>
    set((state) => {
      const { [tabId]: _removed, ...docs } = state.docs
      return { docs }
    })
}))

export const EMPTY_PAGE: PageMarkup = { annotations: [], widgets: [] }

const inFlight = new Map<string, Promise<void>>()

/**
 * Reads one page's annotations and form fields from the engine (once, unless `force`). `changed` says where the page differs from
 * what is on screen, so a revision bump draws only that part again (null: the whole page). `annotationsOnly` keeps the form
 * fields already read, for edits that cannot have changed them.
 */
export function loadPageMarkup(tabId: string, page: number, force = false, bumpRevision = false, changed: DirtyBox | null = null, annotationsOnly = false): Promise<void> {
  const known = useMarkup.getState().docs[tabId]?.pages[page]
  if (known && !force) return Promise.resolve()
  const key = `${tabId}:${page}:${force}`
  const pending = inFlight.get(key)
  if (pending) return pending

  const info = useWorkspace.getState().documents[tabId]
  if (!info) return Promise.resolve()
  const engine = getEngine()
  const work = Promise.all([
    engine.getAnnotations(info.engineId, page),
    annotationsOnly && known ? Promise.resolve(known.widgets) : engine.getWidgets(info.engineId, page)
  ])
    .then(([annotations, widgets]) => {
      // The tab may have been closed while the engine was working.
      if (!useWorkspace.getState().documents[tabId]) return
      if (bumpRevision) recordDirty(info.engineId, page, (useMarkup.getState().docs[tabId]?.revisions[page] ?? 0) + 1, changed)
      useMarkup.getState().setPage(
        tabId,
        page,
        { annotations: annotations.filter((a) => !HIDDEN_TYPES.has(a.type)), widgets },
        bumpRevision
      )
    })
    .catch(() => {
      if (!known) useMarkup.getState().setPage(tabId, page, EMPTY_PAGE, false)
    })
    .finally(() => inFlight.delete(key))
  inFlight.set(key, work)
  return work
}

// Refreshes of one page run one after another: each reads the engine after the edit that asked for it, and one that joined
// a read already under way would see the page as it was before that edit.
const refreshing = new Map<string, Promise<void>>()

/**
 * Reloads a page after an edit and makes it render again. `changed` is the box the edit touched, in points from the page's
 * top-left (leave it out when unsure: the whole page is then drawn again); `annotationsOnly` skips reading the form fields.
 */
export function refreshPage(tabId: string, page: number, changed: DirtyBox | null = null, annotationsOnly = false): Promise<void> {
  const key = `${tabId}:${page}`
  const next = (refreshing.get(key) ?? Promise.resolve()).then(() => loadPageMarkup(tabId, page, true, true, changed, annotationsOnly))
  refreshing.set(key, next)
  void next.finally(() => {
    if (refreshing.get(key) === next) refreshing.delete(key)
  })
  return next
}

/** Makes a page render again without reading anything (its content changed in place and its annotations did not). */
export function repaintPage(tabId: string, page: number, changed: DirtyBox | null): void {
  const info = useWorkspace.getState().documents[tabId]
  const doc = useMarkup.getState().docs[tabId]
  const markup = doc?.pages[page]
  if (!info || !markup) {
    void refreshPage(tabId, page, changed)
    return
  }
  recordDirty(info.engineId, page, (doc.revisions[page] ?? 0) + 1, changed)
  useMarkup.getState().setPage(tabId, page, markup, true)
}

const loadingAll = new Map<string, Promise<void>>()

/** Reads every page in the background, so the comments list and form detection are complete. Callers that need the result can wait for the returned promise. */
export function loadAllMarkup(tabId: string): Promise<void> {
  const running = loadingAll.get(tabId)
  if (running) return running
  const info = useWorkspace.getState().documents[tabId]
  if (!info || useMarkup.getState().docs[tabId]?.complete) return Promise.resolve()
  const work = (async (): Promise<void> => {
    try {
      for (let page = 0; page < info.pageCount; page++) {
        if (!useWorkspace.getState().documents[tabId]) return
        await loadPageMarkup(tabId, page)
        // Give renders a turn between pages of a long document.
        if (page % 10 === 9) await new Promise((resolve) => setTimeout(resolve, 0))
      }
      useMarkup.getState().patch(tabId, { complete: true })
    } finally {
      loadingAll.delete(tabId)
    }
  })()
  loadingAll.set(tabId, work)
  return work
}

export function allAnnotations(doc: DocMarkup | undefined): PdfAnnotationObject[] {
  if (!doc) return []
  return Object.keys(doc.pages)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap((page) => doc.pages[page].annotations)
}

export function documentHasFields(doc: DocMarkup | undefined): boolean {
  return !!doc && Object.values(doc.pages).some((page) => page.widgets.length > 0)
}
