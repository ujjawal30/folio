import type { OpenedFile } from '@shared/ipc'
import { getEngine } from '../engine/pdfiumEngine'
import { PdfError } from '../engine/types'
import { evictDocument } from '../viewer/bitmapCache'
import { forgetDocumentText } from '../viewer/TextLayer'
import { toolById } from '@shared/tools'
import type { ToolId, ToolMode } from '../viewer/markupTools'
import { guard, type Permission } from './permissions'
import { failWithSheet } from './errors'
import { recordLock } from './recentLock'
import { startCombine } from './pages'
import { openCompressDialog } from './compress'
import { startCompare } from './compare'
import { openPdfaDialog } from './pdfa'
import { checkSignatures, openSignDialog } from './signing'
import { openExportDialog } from './export'
import { openRecognizeDialog } from './scan'
import { openWizard } from './wizards'
import { openProtectDialog, openSanitizeDialog } from './security'
import type { SearchJob } from '../engine/types'
import {
  clampZoom,
  HOME_TAB_ID,
  initialSearch,
  stepZoom,
  useWorkspace,
  type SearchState, type ZoomMode } from './workspace'

const THUMBNAIL_WIDTH = 320

function askPassword(name: string, retry: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    useWorkspace.getState().setPasswordRequest({ name, retry, resolve })
  })
}

/** Paths being opened right now, so a second click on the same file while it loads does not open it twice. */
const openingPaths = new Set<string>()

const baseName = (path: string): string => path.split(/[\\/]/).pop() || path

/** Shows `name` as opening (the "Opening…" indicator) until `task` settles. `openingId` is passed to the task so it can pause the indicator. */
async function whileOpening(name: string, task: (openingId: number) => Promise<void>): Promise<void> {
  const { beginOpening, endOpening } = useWorkspace.getState()
  const id = beginOpening(name)
  try {
    await task(id)
  } finally {
    endOpening(id)
  }
}

async function openOne(file: OpenedFile, openingId?: number): Promise<void> {
  const workspace = useWorkspace.getState()
  const existing = Object.entries(workspace.documents).find(([, info]) => info.path === file.path)
  if (existing) {
    workspace.setActiveTab(existing[0])
    return
  }

  const engine = getEngine()
  let password = ''
  let retry = false
  for (;;) {
    // The engine takes ownership of the buffer it is given, so hand it a copy
    // in case we have to retry with a password.
    const copy = file.data.slice().buffer
    try {
      const result = await engine.open(copy, password)
      const tabId = useWorkspace.getState().addDocument({
        engineId: result.docId,
        name: file.name,
        path: file.path,
        fileSize: file.data.byteLength,
        title: result.meta.Title,
        rotated: result.rotated,
        password,
        security: result.security,
        meta: result.meta,
        pageCount: result.pageCount,
        pages: result.pages
      })
      // The file needed a password to open exactly when the first try with none failed.
      void registerRecent(tabId, file.path, password !== '')
      void checkSignatures(tabId, file.data, password)
      return
    } catch (error) {
      if (error instanceof PdfError && (error.code === 'password-required' || error.code === 'wrong-password')) {
        // The password dialog takes over from the indicator while it waits for the user.
        if (openingId !== undefined) useWorkspace.getState().patchOpening(openingId, { paused: true })
        const entered = await askPassword(file.name, retry)
        if (openingId !== undefined) useWorkspace.getState().patchOpening(openingId, { paused: false })
        if (entered === null) return
        password = entered
        retry = true
        continue
      }
      failWithSheet(`Couldn’t open ${file.name}`, error, file.path ? [{ label: 'Try again', run: () => void openPaths([file.path]) }] : [])
      return
    }
  }
}

async function registerRecent(tabId: string, path: string, locked: boolean): Promise<void> {
  const recents = await window.api.addRecent(path)
  useWorkspace.getState().setRecents(recents)
  await recordLock(path, locked)
  // A file behind a password gets no preview: the picture would sit on disk in the clear.
  if (locked) return
  try {
    const info = useWorkspace.getState().documents[tabId]
    if (!info || info.pageCount === 0) return
    const job = getEngine().renderPage(info.engineId, 0, THUMBNAIL_WIDTH, 1)
    const bitmap = await job.promise
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    const thumbnail = canvas.toDataURL('image/jpeg', 0.7)
    useWorkspace.getState().setRecents(await window.api.setRecentThumbnail(path, thumbnail))
  } catch {
    // A missing thumbnail is cosmetic.
  }
}

export async function openFiles(files: OpenedFile[]): Promise<void> {
  for (const file of files) await whileOpening(file.name, (id) => openOne(file, id))
}

/** Reads and opens a file by path; `quiet` skips the notice for a file that cannot be read. A path already being opened is ignored. */
async function openPath(path: string, quiet: boolean): Promise<void> {
  if (openingPaths.has(path)) return
  openingPaths.add(path)
  try {
    await whileOpening(baseName(path), async (id) => {
      const file = await window.api.readFile(path)
      if (file) await openOne(file, id)
      else if (!quiet) useWorkspace.getState().notify('warning', `Couldn’t open ${baseName(path)}. Check that the file still exists, then try again.`)
    })
  } finally {
    openingPaths.delete(path)
  }
}

export async function openPaths(paths: string[]): Promise<void> {
  for (const path of paths) await openPath(path, false)
}

/** Like openPaths, but a file that is gone is skipped without a notice (used when tabs are restored or reopened). */
export async function openPathsQuietly(paths: string[]): Promise<void> {
  for (const path of paths) await openPath(path, true)
}

export async function openFileDialog(): Promise<void> {
  await openFiles(await window.api.openFileDialog())
}

export function closeTab(tabId: string): void {
  searchJobs.get(tabId)?.cancel()
  searchJobs.delete(tabId)
  const closed = useWorkspace.getState().closeTab(tabId)
  if (closed) {
    evictDocument(closed.engineId)
    forgetDocumentText(closed.engineId)
    void getEngine().close(closed.engineId)
  }
}

export function closeActiveTab(): void {
  const { activeTabId } = useWorkspace.getState()
  if (activeTabId !== HOME_TAB_ID) closeTab(activeTabId)
}

export function cycleTab(direction: 1 | -1): void {
  const { tabs, activeTabId, setActiveTab } = useWorkspace.getState()
  const index = tabs.findIndex((tab) => tab.id === activeTabId)
  setActiveTab(tabs[(index + direction + tabs.length) % tabs.length].id)
}

/** Opens a tool from the tool grid or the tool pane. */
export function launchTool(toolId: string): void {
  const workspace = useWorkspace.getState()
  const tool = toolById(toolId)
  if (!tool) return
  const tabId = workspace.activeTabId
  const hasDocument = !!workspace.documents[tabId]
  // With a document open, most panel tools show their panel in the Inspector. Digital signing and PDF/A are dialogs, so they open straight away.
  const panelOf: Record<string, string> = {
    edit: 'edit',
    organize: 'organize',
    export: 'convert',
    compress: 'compress',
    protect: 'protect',
    redact: 'redact',
    measure: 'measure'
  }
  if (hasDocument && panelOf[toolId]) {
    // Export opens on Word, the format the panel shows first, so one button of the Convert toolbar is on.
    workspace.patchView(tabId, { leftPanel: panelOf[toolId], openForm: toolId === 'export' ? 'docx' : null, readMode: false })
    if (toolId === 'organize') workspace.patchView(tabId, { organize: true, pageSelection: [workspace.views[tabId]?.currentPage ?? 0] })
    else if (toolId === 'redact') enterMode(tabId, 'redact', 'redact-text')
    else if (toolId === 'measure') enterMode(tabId, 'measure', 'measure-distance')
    return
  }
  // Tools that start from a page of choices (Create a PDF, Combine, Compare...) open in a tab; Prepare a form and Scan & OCR act on an open document directly.
  if (tool.landing === 'wizard' && !(hasDocument && (toolId === 'prepare-form' || toolId === 'scan-ocr'))) {
    if (toolId === 'combine') void startCombine(hasDocument ? tabId : undefined)
    else if (toolId === 'compare') void startCompare(hasDocument ? tabId : undefined)
    else openWizard(toolId)
    return
  }
  if (tool.requiresDoc && !hasDocument) {
    // Like Acrobat: the tool opens in its own tab and asks for a file there.
    workspace.openToolPage(tool.id, tool.title)
    return
  }
  if (toolId === 'combine') void startCombine(hasDocument ? tabId : undefined)
  else if (toolId === 'organize') workspace.patchView(tabId, { organize: true, pageSelection: [workspace.views[tabId]?.currentPage ?? 0] })
  else if (toolId === 'comment') enterMode(tabId, 'comment')
  else if (toolId === 'fill-sign') enterMode(tabId, 'fillsign', 'fs-text')
  else if (toolId === 'stamp') enterMode(tabId, 'comment', 'stamp')
  else if (toolId === 'redact') enterMode(tabId, 'redact', 'redact-text')
  else if (toolId === 'protect') openProtectDialog(tabId)
  else if (toolId === 'sanitize') openSanitizeDialog(tabId)
  else if (toolId === 'compress') openCompressDialog(tabId)
  else if (toolId === 'edit') enterMode(tabId, 'edit', 'edit-text')
  else if (toolId === 'prepare-form') enterMode(tabId, 'form')
  else if (toolId === 'measure') enterMode(tabId, 'measure', 'measure-distance')
  else if (toolId === 'certificates') openSignDialog(tabId)
  else if (toolId === 'standards') void openPdfaDialog(tabId)
  else if (toolId === 'export') openExportDialog(tabId)
  else if (toolId === 'scan-ocr') openRecognizeDialog(tabId)
}

const MODE_PERMISSION: Record<Exclude<ToolMode, 'view'>, Permission> = {
  comment: 'annotate',
  fillsign: 'forms',
  redact: 'modify',
  edit: 'modify',
  sign: 'modify',
  form: 'modify',
  measure: 'annotate'
}

/** Switches a tab to an editing mode, unless the document's owner has forbidden what the mode does. */
export function enterMode(tabId: string, mode: Exclude<ToolMode, 'view'>, tool: ToolId = 'select'): void {
  if (!guard(tabId, MODE_PERMISSION[mode])) return
  // A tool and a page of a panel are never on together: arming a tool puts away the page that was open (a form, Find, Review).
  useWorkspace.getState().patchView(tabId, { mode, tool, ...(tool !== 'select' ? { openForm: null } : {}) })
}

/**
 * Chooses a tool of the floating toolbar. In a mode whose options live in a panel of its own that has nothing else to show (Prepare a
 * form), only the tool changes, so the panel stays; otherwise the tool's own mode starts.
 */
export function enterTool(tabId: string, mode: Exclude<ToolMode, 'view'>, tool: ToolId = 'select'): void {
  enterMode(tabId, mode, tool)
}

/** Turns a mode on, or back off if it is already on. */
export function toggleMode(tabId: string, mode: Exclude<ToolMode, 'view'>): void {
  const view = useWorkspace.getState().views[tabId]
  if (view?.mode === mode) useWorkspace.getState().patchView(tabId, { mode: 'view', tool: 'select' })
  else enterMode(tabId, mode)
}

export function zoomBy(tabId: string, direction: 1 | -1): void {
  const { views, patchView } = useWorkspace.getState()
  const view = views[tabId]
  if (!view) return
  patchView(tabId, { zoomMode: 'custom', zoom: clampZoom(stepZoom(view.effectiveZoom, direction)) })
}

export function setZoom(tabId: string, zoom: number): void {  useWorkspace.getState().patchView(tabId, { zoomMode: 'custom', zoom: clampZoom(zoom) })
}

export function setZoomMode(tabId: string, mode: Exclude<ZoomMode, 'custom'>): void {
  useWorkspace.getState().patchView(tabId, { zoomMode: mode })
}

// --- Page display ------------------------------------------------------------

/** Turns the view (not the file) a quarter turn. */
export function rotateView(tabId: string, direction: 1 | -1 = 1): void {
  const view = useWorkspace.getState().views[tabId]
  if (!view) return
  const turn = (((view.viewRotation + direction * 90) % 360) + 360) % 360
  useWorkspace.getState().patchView(tabId, { viewRotation: turn as 0 | 90 | 180 | 270 })
}

export function setPageLayout(tabId: string, patch: { pageLayout?: 'single' | 'two'; cover?: boolean; scrolling?: boolean }): void {
  const { patchView, scrollToPage, views } = useWorkspace.getState()
  patchView(tabId, patch)
  // Keep the page being read in view after the arrangement changes.
  const page = views[tabId]?.currentPage ?? 0
  scrollToPage(tabId, page, undefined, false)
}

/** Goes back to where the view was before the last jump (and its zoom). */
export function previousView(tabId: string): void {
  const { views, patchView, scrollToPage } = useWorkspace.getState()
  const view = views[tabId]
  const spot = view?.back[view.back.length - 1]
  if (!view || !spot) return
  patchView(tabId, { back: view.back.slice(0, -1), zoomMode: spot.zoomMode, zoom: spot.zoom })
  scrollToPage(tabId, spot.page, undefined, false)
}

/** Arms (or disarms) a tool that works on a dragged area of the page. */
export function setAreaTool(tabId: string, tool: 'zoom' | 'snapshot' | null): void {
  useWorkspace.getState().patchView(tabId, { areaTool: tool, panTool: false, ...(tool ? { mode: 'view' as const, tool: 'select' as const } : {}) })
}

// --- Find in document -------------------------------------------------------

const searchJobs = new Map<string, SearchJob>()

function patchSearch(tabId: string, patch: Partial<SearchState>): void {
  const { views, patchView } = useWorkspace.getState()
  const view = views[tabId]
  if (view) patchView(tabId, { search: { ...view.search, ...patch } })
}

export function openSearch(tabId: string): void {
  const view = useWorkspace.getState().views[tabId]
  if (view) patchSearch(tabId, { open: true, focusNonce: view.search.focusNonce + 1 })
}

export function closeSearch(tabId: string): void {
  searchJobs.get(tabId)?.cancel()
  searchJobs.delete(tabId)
  patchSearch(tabId, { ...initialSearch, query: '', open: false })
}

function revealMatch(tabId: string, index: number): void {
  const { views, scrollToPage } = useWorkspace.getState()
  const match = views[tabId]?.search.matches[index]
  if (!match) return
  const top = Math.min(...match.rects.map((rect) => rect.y))
  scrollToPage(tabId, match.page, top)
}

/** Makes the nth search match the current one and brings it into view. */
export function goToMatch(tabId: string, index: number): void {
  const search = useWorkspace.getState().views[tabId]?.search
  if (!search || index < 0 || index >= search.matches.length) return
  patchSearch(tabId, { current: index })
  revealMatch(tabId, index)
}

export function runSearch(tabId: string, query: string, matchCase: boolean): void {
  const { documents, views } = useWorkspace.getState()
  const info = documents[tabId]
  const view = views[tabId]
  if (!info || !view) return

  searchJobs.get(tabId)?.cancel()
  searchJobs.delete(tabId)

  if (query.length === 0) {
    patchSearch(tabId, { query, matchCase, running: false, matches: [], current: -1, truncated: false })
    return
  }

  patchSearch(tabId, { query, matchCase, running: true })
  const job = getEngine().search(info.engineId, query, matchCase)
  searchJobs.set(tabId, job)
  job.promise.then(
    (result) => {
      if (searchJobs.get(tabId) !== job) return
      searchJobs.delete(tabId)
      // Start from the first match on or after the page being read.
      const page = useWorkspace.getState().views[tabId]?.currentPage ?? 0
      const first = result.matches.findIndex((match) => match.page >= page)
      const current = result.matches.length === 0 ? -1 : first >= 0 ? first : 0
      patchSearch(tabId, {
        running: false,
        matches: result.matches,
        truncated: result.truncated,
        current
      })
      revealMatch(tabId, current)
    },
    (error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return
      searchJobs.delete(tabId)
      patchSearch(tabId, { running: false })
      useWorkspace.getState().notify('error', 'Search didn’t finish. Try again.')
    }
  )
}

export function stepMatch(tabId: string, direction: 1 | -1): void {
  const search = useWorkspace.getState().views[tabId]?.search
  if (!search || search.matches.length === 0) return
  const count = search.matches.length
  const current = (search.current + direction + count) % count
  patchSearch(tabId, { current })
  revealMatch(tabId, current)
}

export function showProperties(tabId: string): void {
  useWorkspace.getState().setPropertiesTab(tabId)
}

/**
 * Starts a tool from the All tools page or Home, the way Acrobat's buttons do: a tool whose button says
 * "Choose a file" asks for the file first and then runs on it; the others open straight away.
 */
export async function startTool(toolId: string): Promise<void> {
  const tool = toolById(toolId)
  const workspace = useWorkspace.getState()
  if (tool?.landing === 'wizard') {
    launchTool(toolId)
    return
  }
  if (tool?.button === 'Choose a file' && !workspace.documents[workspace.activeTabId]) {
    const before = workspace.activeTabId
    await openFileDialog()
    const after = useWorkspace.getState()
    if (after.activeTabId !== before && after.documents[after.activeTabId]) launchTool(toolId)
    return
  }
  launchTool(toolId)
}

/**
 * Called from a tool's own tab: asks for a file, opens it in a tab of its own, runs the tool on it and
 * closes the tool's tab (the way a "New document" tab turns into the document in Acrobat).
 */
export async function chooseFileForToolPage(toolId: string, pageTabId: string): Promise<void> {
  await openFileDialog()
  finishToolPage(toolId, pageTabId)
}

/** The same for files already chosen (dropped on the page, or picked from the recent list). */
export async function openFilesForToolPage(toolId: string, pageTabId: string, paths: string[]): Promise<void> {
  await openPaths(paths)
  finishToolPage(toolId, pageTabId)
}

/** When a document is showing (the file was opened), runs the tool on it and closes the page it was chosen on. */
function finishToolPage(toolId: string, pageTabId: string): void {
  const state = useWorkspace.getState()
  if (state.activeTabId !== pageTabId && state.documents[state.activeTabId]) {
    launchTool(toolId)
    useWorkspace.getState().closeTab(pageTabId)
  }
}
