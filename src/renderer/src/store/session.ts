import { openPathsQuietly } from './actions'
import { useSettings } from './preferences'
import { HOME_TAB_ID, useWorkspace, type ViewState } from './workspace'

/**
 * Remembers which documents are open (with the page, zoom and pin of each) and reopens them at the next start.
 * It is kept in local storage, saved a moment after anything changes and once more as the window closes.
 * Files that are gone are skipped, and files that need a password are not reopened, so start-up never asks for one.
 */

const KEY = 'folio.session'
const MAX_RESTORED = 12

interface SessionTab {
  path: string
  page: number
  zoomMode: ViewState['zoomMode']
  zoom: number
  pageLayout: ViewState['pageLayout']
  pinned: boolean
}

interface Session {
  tabs: SessionTab[]
  /** The path of the tab that was showing, or null when it was Home or a tool page. */
  active: string | null
}

/** Set while tabs are being restored, so a half-restored strip is never saved over the full one. */
let restoring = false

function snapshot(): Session {
  const { tabs, documents, views, activeTabId } = useWorkspace.getState()
  const saved: SessionTab[] = []
  for (const tab of tabs) {
    const info = documents[tab.id]
    const view = views[tab.id]
    if (tab.kind !== 'document' || !info?.path || !view) continue
    saved.push({ path: info.path, page: view.currentPage, zoomMode: view.zoomMode, zoom: view.zoom, pageLayout: view.pageLayout, pinned: !!tab.pinned })
  }
  return { tabs: saved, active: documents[activeTabId]?.path || null }
}

export function readSession(): Session | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null
    if (parsed && Array.isArray(parsed.tabs)) return parsed
  } catch {
    // An unreadable session is the same as none.
  }
  return null
}

function writeSession(): void {
  if (restoring) return
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot()))
  } catch {
    // Not remembered; the session is a convenience.
  }
}

/** Saves the session whenever the tabs or their views change (a moment later), and as the window goes away. */
export function startSessionSaving(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(writeSession, 400)
  }
  const unsubscribe = useWorkspace.subscribe((state, previous) => {
    if (state.tabs !== previous.tabs || state.views !== previous.views || state.activeTabId !== previous.activeTabId || state.documents !== previous.documents) schedule()
  })
  window.addEventListener('pagehide', writeSession)
  schedule()
  return () => {
    if (timer) clearTimeout(timer)
    unsubscribe()
    window.removeEventListener('pagehide', writeSession)
  }
}

/** Reopens the saved session (when the setting is on). Resolves once every file has been tried. */
export async function restoreSession(): Promise<void> {
  if (!useSettings.getState().settings.restoreSession) return
  const session = readSession()
  if (!session || session.tabs.length === 0) return
  restoring = true
  try {
    const locked = new Set((await window.api.getRecents()).filter((recent) => recent.locked).map((recent) => recent.path))
    for (const saved of session.tabs.slice(0, MAX_RESTORED)) {
      if (locked.has(saved.path)) continue
      const before = new Set(useWorkspace.getState().tabs.map((tab) => tab.id))
      await openPathsQuietly([saved.path])
      const state = useWorkspace.getState()
      const tab = state.tabs.find((candidate) => !before.has(candidate.id) && state.documents[candidate.id]?.path === saved.path)
      if (!tab) continue
      state.patchView(tab.id, { zoomMode: saved.zoomMode, zoom: saved.zoom, pageLayout: saved.pageLayout })
      if (saved.page > 0) state.scrollToPage(tab.id, saved.page, undefined, false)
      if (saved.pinned) state.pinTab(tab.id, true)
    }
    const state = useWorkspace.getState()
    const active = state.tabs.find((tab) => session.active && state.documents[tab.id]?.path === session.active)
    state.setActiveTab(active ? active.id : HOME_TAB_ID)
  } finally {
    restoring = false
  }
}
