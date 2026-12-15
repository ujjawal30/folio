import { create } from 'zustand'
import type { RecentFile } from '@shared/ipc'
import type { DocumentMeta, PageSize, SearchMatch, SecurityInfo } from '../engine/types'
import type { ToolId, ToolMode } from '../viewer/markupTools'
import type { ToolCategory } from '@shared/tools'
import type { WorkbenchModeId } from '../commands/modes'
import { useSettings } from './preferences'

export const HOME_TAB_ID = 'home'

/** What the Home page shows: the recent files, the starred ones, or the tool library (all of it, or one group). */
export type HomeSection = 'recent' | 'starred' | 'tools' | `tools:${ToolCategory}`

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 8
export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8]

export type ZoomMode = 'fit-width' | 'fit-page' | 'fit-height' | 'fit-content' | 'custom'

/** A place to come back to with Previous view. */
export interface ViewSpot {
  page: number
  zoomMode: ZoomMode
  zoom: number
}
/** The tool panels that open on the left from the command bar. */
export type LeftPanelId = 'edit' | 'convert' | 'esign' | (string & {})
/** The left panel that holds each mode's options (modes the quick palette handles have none). */
export const MODE_PANEL: Partial<Record<ToolMode, LeftPanelId>> = {
  redact: 'redact',
  measure: 'measure',
  fillsign: 'esign',
  edit: 'edit',
  form: 'prepare-form',
  sign: 'certificates'
}
/** The left panel of Organize pages, which owns the page grid. */
export const ORGANIZE_PANEL: LeftPanelId = 'organize'
/** The panel open beside the page: the Navigator's current tab on the left. */
export type RightPanelId = 'comments' | 'bookmarks' | 'pages' | 'fields' | 'search' | 'signatures'

export interface Tab {
  id: string
  /** home: the start page; document: an open PDF; toolpage: a tool opened with no file yet; settings: the Settings page. */
  kind: 'home' | 'document' | 'toolpage' | 'settings'
  title: string
  /** For a toolpage tab, the tool it shows. */
  toolId?: string
  /** A pinned tab sits next to Home, shows only its icon, and is left alone by "Close other tabs". */
  pinned?: boolean
}

/** What is remembered of a document tab that was closed, so Reopen closed tab can bring it back where it was. */
export interface ClosedTab {
  path: string
  name: string
  pinned: boolean
  page: number
  zoomMode: ZoomMode
  zoom: number
  pageLayout: 'single' | 'two'
}

const MAX_CLOSED_TABS = 10

/** What the engine knows about an open document. */
export interface DocumentInfo {
  engineId: number
  name: string
  path: string
  /** File size in bytes. */
  fileSize: number
  /** Set after redactions are applied: the name the next save suggests. It always asks where to save, so the original file is kept as it was. */
  saveAsName?: string
  title?: string
  meta: DocumentMeta
  /** Pages with a /Rotate entry. Annotations on them are drawn in displayed space like any other page; editing text is not available on them. */
  rotated: boolean[]
  /**
   * The password the file is opened with ('' if none), kept in memory to reopen the file after
   * changes. It is the owner password once that is known, so the owner's access carries over.
   */
  password: string
  /** Whether the file is protected, and what its permissions allow. */
  security: SecurityInfo
  pageCount: number
  pages: PageSize[]
}

export interface SearchState {
  open: boolean
  query: string
  matchCase: boolean
  running: boolean
  matches: SearchMatch[]
  /** Index into `matches`, or -1 when there is no current match. */
  current: number
  truncated: boolean
  /** Bumped to move keyboard focus back into the search box. */
  focusNonce: number
}

export const initialSearch: SearchState = {
  open: false,
  query: '',
  matchCase: false,
  running: false,
  matches: [],
  current: -1,
  truncated: false,
  focusNonce: 0
}

export interface ViewState {
  zoomMode: ZoomMode
  /** Zoom factor; 1 is 100%. Used directly when `zoomMode` is 'custom'. */
  zoom: number
  /** Zoom actually applied after resolving the fit modes. */
  effectiveZoom: number
  currentPage: number
  /** Window frame: the tool panel open on the left (the command bar's tabs). */
  leftPanel: LeftPanelId | null
  /** Window frame: the panel open on the right (the rail's toggles). */
  rightPanel: RightPanelId | null
  /** A form inside the left panel that should be open (set when a command asks for it, cleared once shown). */
  openForm: string | null
  /** One page at a time or two side by side. */
  pageLayout: 'single' | 'two'
  /** Two-page view: the first page stands alone. */
  cover: boolean
  /** Scroll through the pages; off shows one page (or pair) at a time. */
  scrolling: boolean
  /** The view is turned this many degrees clockwise; the file is not changed. */
  viewRotation: 0 | 90 | 180 | 270
  /** A tool that works on a dragged area of the page: zoom into it, or copy it as a picture. */
  areaTool: 'zoom' | 'snapshot' | null
  /** Where the view was before the last jumps, newest last. */
  back: ViewSpot[]
  /** Keep the chosen palette tool after placing something, instead of going back to Select. */
  pinTool: boolean
  /** The Inspector was opened by placing something (not by the Details button): it shows that item and goes when the item is let go. */
  inspectSelection: boolean
  /** The Pan tool: dragging the page scrolls it. */
  panTool: boolean
  /** Read mode: only the document, with the bars and panels hidden. */
  readMode: boolean
  /** the Inspector (the right-hand dock) is open: it shows the selected annotation, or else the document. */
  inspectorOpen: boolean
  /** which workbench mode's tools the toolbar shows (Read, Annotate, Edit, Forms & Sign, Pages, Protect, Convert). */
  workbench: WorkbenchModeId
  /** Which set of editing tools is showing under the main toolbar. */
  mode: ToolMode
  /** The tool that clicks on the page use. */
  tool: ToolId
  /** Show form fields with a coloured background. */
  highlightFields: boolean
  /** The Organize Pages grid is showing instead of the reading view. */
  organize: boolean
  /** Pages selected in the Organize Pages grid (zero-based, ascending). */
  pageSelection: number[]
  /** Clicking a page in the Organize Pages grid adds it to the selection instead of replacing it. */
  organizeMulti: boolean
  /** Width in pixels of a thumbnail in the Organize Pages grid. */
  thumbSize: number
  /** A page change is being applied. */
  busy: boolean
  /**
   * Ask the page list to scroll to a page (and optionally a point `y` down it);
   * `nonce` makes repeated requests distinct.
   */
  scrollRequest: { page: number; nonce: number; y?: number } | null
  search: SearchState
}

export interface Notice {
  id: number
  intent: 'info' | 'warning' | 'error'
  text: string
  /** A button on the notice ("Undo"): it runs, and the notice goes. A notice with one stays longer. */
  action?: { label: string; run(): void }
}

/** A file that is being read and opened right now (its tab does not exist yet). */
export interface OpeningFile {
  id: number
  name: string
  /** Hidden while a dialog (the password prompt) is waiting on the user, so the two do not stack. */
  paused?: boolean
}

export interface PasswordRequest {
  name: string
  retry: boolean
  resolve: (password: string | null) => void
}

interface WorkspaceState {
  tabs: Tab[]
  /** Recently closed document tabs, newest last (only files that are on disk). */
  closedTabs: ClosedTab[]
  activeTabId: string
  documents: Record<string, DocumentInfo>
  views: Record<string, ViewState>
  recents: RecentFile[]
  /** The Home page's current section. It lives here so that other pages can send the user to the tool library. */
  homeSection: HomeSection
  notices: Notice[]
  /** Files being read and opened, for the "Opening…" indicator. */
  opening: OpeningFile[]
  passwordRequest: PasswordRequest | null
  /** Tab whose document properties dialog is open. */
  propertiesTabId: string | null

  addDocument(info: DocumentInfo): string
  updateDocument(id: string, patch: Partial<DocumentInfo>): void
  closeTab(id: string): DocumentInfo | undefined
  /** Goes to the Home tab, on the given section if one is named. */
  showHome(section?: HomeSection): void
  setHomeSection(section: HomeSection): void
  /** Shows a tool's own tab (a tool opened with no file), adding it if it is not open. */
  openToolPage(toolId: string, title: string): string
  /** Shows the Settings tab, opening it if it is not open. There is only ever one. */
  openSettingsTab(): string
  setActiveTab(id: string): void
  moveTab(fromId: string, toId: string): void
  /** Pins or unpins a tab; pinned tabs gather next to Home. */
  pinTab(id: string, pinned: boolean): void
  /** Takes the most recently closed tab off the list (Reopen closed tab opens it). */
  popClosedTab(): ClosedTab | undefined
  patchView(id: string, patch: Partial<ViewState>): void
  /** `record: false` does not leave a way back (Previous view uses it). */
  scrollToPage(id: string, page: number, y?: number, record?: boolean): void
  setPropertiesTab(id: string | null): void
  setRecents(recents: RecentFile[]): void
  notify(intent: Notice['intent'], text: string, action?: Notice['action']): void
  dismissNotice(id: number): void
  /** Shows a file as opening; returns its id for `patchOpening` and `endOpening`. */
  beginOpening(name: string): number
  patchOpening(id: number, patch: Partial<Omit<OpeningFile, 'id'>>): void
  endOpening(id: number): void
  setPasswordRequest(request: PasswordRequest | null): void
}

const newView = (): ViewState => {
  const { defaultZoom, defaultLayout } = useSettings.getState().settings
  return {
  zoomMode: defaultZoom === 'actual' ? 'custom' : defaultZoom,
  zoom: 1,
  effectiveZoom: 1,
  currentPage: 0,
  leftPanel: null,
  openForm: null,
  pageLayout: defaultLayout,
  cover: false,
  scrolling: true,
  viewRotation: 0,
  areaTool: null,
  back: [],
  rightPanel: null,
  pinTool: false,
  inspectSelection: false,
  panTool: false,
  readMode: false,
  workbench: 'read',
  inspectorOpen: false,
  mode: 'view',
  tool: 'select',
  highlightFields: true,
  organize: false,
  pageSelection: [],
  organizeMulti: false,
  thumbSize: 150,
  busy: false,
  scrollRequest: null,
  search: initialSearch
  }
}

let tabCounter = 0
let noticeCounter = 0
let openingCounter = 0
let scrollNonce = 0

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  tabs: [{ id: HOME_TAB_ID, kind: 'home', title: 'Home' }],
  closedTabs: [],
  activeTabId: HOME_TAB_ID,
  documents: {},
  views: {},
  recents: [],
  homeSection: 'recent',
  notices: [],
  opening: [],
  passwordRequest: null,
  propertiesTabId: null,

  addDocument: (info) => {
    const id = `doc-${++tabCounter}`
    set((state) => ({
      tabs: [...state.tabs, { id, kind: 'document', title: info.title || info.name }],
      activeTabId: id,
      documents: { ...state.documents, [id]: info },
      views: { ...state.views, [id]: newView() }
    }))
    return id
  },

  updateDocument: (id, patch) =>
    set((state) => {
      const info = state.documents[id]
      if (!info) return state
      const next = { ...info, ...patch }
      return {
        documents: { ...state.documents, [id]: next },
        tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, title: next.title || next.name } : tab))
      }
    }),

  closeTab: (id) => {
    if (id === HOME_TAB_ID) return undefined
    const state = get()
    const index = state.tabs.findIndex((tab) => tab.id === id)
    if (index < 0) return undefined
    const closed = state.documents[id]
    const closedView = state.views[id]
    const closedTabs =
      closed && closed.path && closedView
        ? [
            ...state.closedTabs.filter((entry) => entry.path !== closed.path),
            {
              path: closed.path,
              name: closed.name,
              pinned: !!state.tabs[index].pinned,
              page: closedView.currentPage,
              zoomMode: closedView.zoomMode,
              zoom: closedView.zoom,
              pageLayout: closedView.pageLayout
            }
          ].slice(-MAX_CLOSED_TABS)
        : state.closedTabs
    const tabs = state.tabs.filter((tab) => tab.id !== id)
    const { [id]: _doc, ...documents } = state.documents
    const { [id]: _view, ...views } = state.views
    const activeTabId =
      state.activeTabId === id ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? HOME_TAB_ID) : state.activeTabId
    set({
      tabs,
      closedTabs,
      documents,
      views,
      activeTabId,
      propertiesTabId: state.propertiesTabId === id ? null : state.propertiesTabId
    })
    return closed
  },

  showHome: (section) => set(section ? { activeTabId: HOME_TAB_ID, homeSection: section } : { activeTabId: HOME_TAB_ID }),

  setHomeSection: (homeSection) => set({ homeSection }),

  openToolPage: (toolId, title) => {
    const existing = get().tabs.find((tab) => tab.kind === 'toolpage' && tab.toolId === toolId)
    if (existing) {
      set({ activeTabId: existing.id })
      return existing.id
    }
    const id = `tool-${++tabCounter}`
    set((state) => ({ tabs: [...state.tabs, { id, kind: 'toolpage', title, toolId }], activeTabId: id }))
    return id
  },

  openSettingsTab: () => {
    const existing = get().tabs.find((tab) => tab.kind === 'settings')
    if (existing) {
      set({ activeTabId: existing.id })
      return existing.id
    }
    const id = `settings-${++tabCounter}`
    set((state) => ({ tabs: [...state.tabs, { id, kind: 'settings', title: 'Settings' }], activeTabId: id }))
    return id
  },

  setActiveTab: (id) => {
    if (get().tabs.some((tab) => tab.id === id)) set({ activeTabId: id })
  },

  moveTab: (fromId, toId) => {
    if (fromId === toId || fromId === HOME_TAB_ID || toId === HOME_TAB_ID) return
    set((state) => {
      const tabs = [...state.tabs]
      const from = tabs.findIndex((tab) => tab.id === fromId)
      const to = tabs.findIndex((tab) => tab.id === toId)
      if (from < 0 || to < 0) return state
      const [moved] = tabs.splice(from, 1)
      // Pinned tabs stay in front of the others: a tab can be moved within its own group only.
      const pinnedCount = tabs.filter((tab) => tab.pinned).length
      const at = moved.pinned ? Math.min(to, pinnedCount + 1) : Math.max(to, pinnedCount + 1)
      tabs.splice(Math.max(1, at), 0, moved)
      return { tabs }
    })
  },

  pinTab: (id, pinned) => {
    if (id === HOME_TAB_ID) return
    set((state) => {
      const target = state.tabs.find((tab) => tab.id === id)
      if (!target || !!target.pinned === pinned) return state
      const others = state.tabs.filter((tab) => tab.id !== HOME_TAB_ID && tab.id !== id)
      const pinnedOthers = others.filter((tab) => tab.pinned)
      const unpinnedOthers = others.filter((tab) => !tab.pinned)
      const changed = { ...target, pinned }
      const home = state.tabs.find((tab) => tab.id === HOME_TAB_ID)
      if (!home) return state
      // Newly pinned goes last among the pinned; newly unpinned goes first among the others.
      const tabs = [home, ...pinnedOthers, changed, ...unpinnedOthers]
      return { tabs }
    })
  },

  popClosedTab: () => {
    const closed = get().closedTabs
    const last = closed[closed.length - 1]
    if (last) set({ closedTabs: closed.slice(0, -1) })
    return last
  },

  patchView: (id, patch) =>
    set((state) => {
      const view = state.views[id]
      if (!view) return state
      const next = { ...view, ...patch }
      // A mode's options (and the Organize pages grid's) live in its tool's left panel: starting the mode opens the
      // panel, and moving the panel to something else (or closing it) ends the mode, so a mode never runs without
      // its controls on screen.
      let panel = patch.leftPanel
      if (panel === undefined) {
        if (patch.mode !== undefined && patch.mode !== view.mode && MODE_PANEL[patch.mode]) panel = MODE_PANEL[patch.mode]
        else if (patch.organize === true && !view.organize) panel = ORGANIZE_PANEL
        // Starting a mode that has no panel (Annotate's tools) while a panel is still open: a tool and a panel page are never on
        // together, so the panel (and the Organize grid) closes.
        else if (patch.mode !== undefined && patch.mode !== 'view' && patch.mode !== view.mode && !MODE_PANEL[patch.mode] && view.leftPanel) {
          next.leftPanel = null
          next.openForm = null
          if (patch.organize === undefined) next.organize = false
        }
        if (panel !== undefined) next.leftPanel = panel
      }
      if (panel !== undefined) {
        const owner = MODE_PANEL[view.mode]
        // Opening a panel page ends the tool that was armed (a mode's own panel is the tool's, so it does not).
        if (patch.mode === undefined && (owner ? panel !== owner : !!panel && view.mode === 'comment' && view.tool !== 'select')) {
          next.mode = 'view'
          next.tool = 'select'
        }
        if (patch.organize === undefined && view.organize && panel !== ORGANIZE_PANEL) next.organize = false
      }
      // However the mode ends (Done, another tool, the panel closed or changed), the form's panel has nothing left to show and the Fields pane goes.
      const leavingForm = view.mode === 'form' && next.mode !== 'form'
      if (leavingForm && patch.leftPanel === undefined && next.leftPanel === MODE_PANEL.form) next.leftPanel = null
      // Redact is the same: when its tool, Find or Review is put away the mode ends and the panel goes too.
      if (view.mode === 'redact' && next.mode === 'view' && patch.leftPanel === undefined && next.leftPanel === MODE_PANEL.redact) {
        next.leftPanel = null
        next.openForm = null
      }
      // Fill & Sign is the same: when its tool is put away (Select, V, choosing the tool again) the mode ends and its panel goes too.
      if (view.mode === 'fillsign' && next.mode === 'view' && patch.leftPanel === undefined && next.leftPanel === MODE_PANEL.fillsign) next.leftPanel = null
      // Preparing a form brings the Fields pane with it.
      if (leavingForm && patch.rightPanel === undefined && next.rightPanel === 'fields') next.rightPanel = null
      else if (patch.mode === 'form' && view.mode !== 'form' && patch.rightPanel === undefined) next.rightPanel = 'fields'
      return { views: { ...state.views, [id]: next } }
    }),

  scrollToPage: (id, page, y, record = true) => {
    const info = get().documents[id]
    if (!info) return
    const clamped = Math.max(0, Math.min(info.pageCount - 1, page))
    const view = get().views[id]
    // A jump of more than a page leaves a way back (Previous view); stepping one page does not.
    const back =
      record && view && Math.abs(clamped - view.currentPage) > 1
        ? [...view.back, { page: view.currentPage, zoomMode: view.zoomMode, zoom: view.zoom }].slice(-30)
        : view?.back
    get().patchView(id, { scrollRequest: { page: clamped, nonce: ++scrollNonce, y }, ...(back ? { back } : {}) })
  },

  setPropertiesTab: (propertiesTabId) => set({ propertiesTabId }),

  setRecents: (recents) => set({ recents }),

  notify: (intent, text, action) => {
    const id = ++noticeCounter
    set((state) => ({ notices: [...state.notices.slice(-3), { id, intent, text, action }] }))
    setTimeout(() => get().dismissNotice(id), action ? 10000 : 6000)
  },

  dismissNotice: (id) => set((state) => ({ notices: state.notices.filter((n) => n.id !== id) })),

  beginOpening: (name) => {
    const id = ++openingCounter
    set((state) => ({ opening: [...state.opening, { id, name }] }))
    return id
  },

  patchOpening: (id, patch) => set((state) => ({ opening: state.opening.map((file) => (file.id === id ? { ...file, ...patch } : file)) })),

  endOpening: (id) => set((state) => ({ opening: state.opening.filter((file) => file.id !== id) })),

  setPasswordRequest: (passwordRequest) => set({ passwordRequest })
}))

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** The next zoom step above or below `zoom`, as in Acrobat's zoom buttons. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((step) => step > zoom + 0.001) ?? MAX_ZOOM
  return [...ZOOM_STEPS].reverse().find((step) => step < zoom - 0.001) ?? MIN_ZOOM
}

/**
 * The Edit panel shows either an option form (Header and footer, Watermark, Link...) or the controls for what is selected, never
 * both. Selecting text or an object on the page closes the form that was open.
 */
export function closeEditForm(tabId: string): void {
  const view = useWorkspace.getState().views[tabId]
  if (view && view.leftPanel === MODE_PANEL.edit && view.openForm) useWorkspace.getState().patchView(tabId, { openForm: null })
}
