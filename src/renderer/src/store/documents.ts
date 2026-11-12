import { getEngine } from '../engine/pdfiumEngine'
import { evictDocument } from '../viewer/bitmapCache'
import { forgetDocumentText } from '../viewer/TextLayer'
import { closeSearch } from './actions'
import { loadAllMarkup, useMarkup } from './markup'
import { useWorkspace } from './workspace'

/**
 * Swaps the PDF behind a tab for new bytes (after pages were added, removed or moved)
 * while keeping the tab, its zoom and its position. Everything cached against the old
 * document is dropped, because page numbers may now mean different pages.
 */
export async function replaceDocument(tabId: string, bytes: ArrayBuffer, password?: string): Promise<void> {
  const workspace = useWorkspace.getState()
  const info = workspace.documents[tabId]
  if (!info) return
  const engine = getEngine()
  const nextPassword = password ?? info.password
  // The engine takes ownership of what it opens, so give it a copy. Opening first means a file
  // that cannot be opened (a wrong password) leaves the tab as it was.
  const opened = await engine.open(bytes.slice(0), nextPassword)
  const previous = info.engineId

  workspace.updateDocument(tabId, {
    password: nextPassword,
    security: opened.security,
    engineId: opened.docId,
    pageCount: opened.pageCount,
    pages: opened.pages,
    rotated: opened.rotated,
    meta: opened.meta
  })
  const view = useWorkspace.getState().views[tabId]
  if (view) {
    workspace.patchView(tabId, {
      currentPage: Math.min(view.currentPage, opened.pageCount - 1),
      pageSelection: view.pageSelection.filter((page) => page < opened.pageCount)
    })
  }
  // Matches found in the old page numbers no longer apply.
  closeSearch(tabId)
  useMarkup.getState().patch(tabId, { pages: {}, revisions: {}, complete: false, selectedId: null, editingId: null })

  evictDocument(previous)
  forgetDocumentText(previous)
  await engine.close(previous)
  void loadAllMarkup(tabId)
}

/** Opens PDF bytes that have no file yet (an extract, or combined files) in a new tab with unsaved changes. */
export async function openBytes(name: string, bytes: ArrayBuffer): Promise<string> {
  const engine = getEngine()
  const opened = await engine.open(bytes.slice(0), '')
  const tabId = useWorkspace.getState().addDocument({
    engineId: opened.docId,
    name,
    path: '',
    fileSize: bytes.byteLength,
    title: undefined,
    meta: opened.meta,
    rotated: opened.rotated,
    password: '',
    security: opened.security,
    pageCount: opened.pageCount,
    pages: opened.pages
  })
  // Nothing is on disk yet, so closing it must ask about saving.
  useMarkup.getState().patch(tabId, { dirty: true })
  return tabId
}
