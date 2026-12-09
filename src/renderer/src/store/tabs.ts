import { getEngine } from '../engine/pdfiumEngine'
import { closeTab, openPathsQuietly } from './actions'
import { openBytes } from './documents'
import { confirmDiscard } from './edits'
import { useMarkup } from './markup'
import { HOME_TAB_ID, useWorkspace } from './workspace'

/**
 * What the tab strip can do beyond opening and closing one tab: the actions behind the tab context menu, the tab
 * shortcuts, and Reopen closed tab. They live here, away from the components, so every shell uses the same ones.
 */

/** A new tab is the Home tab (there is only one): go there with the search box ready to type in. */
export function newTab(): void {
  useWorkspace.getState().showHome('recent')
  // The Home page may have just become visible; focus once it has rendered.
  setTimeout(() => document.querySelector<HTMLInputElement>('input[aria-label="Search your files and tools"]')?.focus(), 50)
}

/** Closes these tabs, asking once about any unsaved changes among them. Pinned tabs are only closed when named. */
export async function closeTabs(ids: string[]): Promise<boolean> {
  const open = new Set(useWorkspace.getState().tabs.map((tab) => tab.id))
  const targets = ids.filter((id) => id !== HOME_TAB_ID && open.has(id))
  if (targets.length === 0) return true
  if (!(await confirmDiscard(targets))) return false
  for (const id of targets) {
    closeTab(id)
    useMarkup.getState().drop(id)
  }
  return true
}

/** Closes every tab but this one, Home and the pinned tabs. */
export function closeOtherTabs(keepId: string): Promise<boolean> {
  const { tabs } = useWorkspace.getState()
  return closeTabs(tabs.filter((tab) => tab.id !== keepId && tab.id !== HOME_TAB_ID && !tab.pinned).map((tab) => tab.id))
}

/** Closes the tabs after this one in the strip (not the pinned ones). */
export function closeTabsToRight(id: string): Promise<boolean> {
  const { tabs } = useWorkspace.getState()
  const at = tabs.findIndex((tab) => tab.id === id)
  return closeTabs(tabs.slice(at + 1).filter((tab) => !tab.pinned).map((tab) => tab.id))
}

/** Brings back the most recently closed document, on the page and at the zoom it had. */
export async function reopenClosedTab(): Promise<boolean> {
  const workspace = useWorkspace.getState()
  const closed = workspace.popClosedTab()
  if (!closed) {
    workspace.notify('info', 'No closed tabs to reopen.')
    return false
  }
  const before = new Set(useWorkspace.getState().tabs.map((tab) => tab.id))
  await openPathsQuietly([closed.path])
  const state = useWorkspace.getState()
  const tab = state.tabs.find((candidate) => !before.has(candidate.id) && state.documents[candidate.id]?.path === closed.path)
  if (!tab) return false
  state.patchView(tab.id, { zoomMode: closed.zoomMode, zoom: closed.zoom, pageLayout: closed.pageLayout })
  if (closed.page > 0) state.scrollToPage(tab.id, closed.page, undefined, false)
  if (closed.pinned) state.pinTab(tab.id, true)
  return true
}

/** Opens the same document again as a separate copy with its current changes. It has no file until it is saved. */
export async function duplicateTab(id: string): Promise<void> {
  const state = useWorkspace.getState()
  const info = state.documents[id]
  if (!info) return
  const bytes = await getEngine().save(info.engineId)
  const base = info.name.replace(/\.pdf$/i, '')
  const tabId = await openBytes(`${base} (copy).pdf`, bytes)
  const view = state.views[id]
  if (view) useWorkspace.getState().patchView(tabId, { zoomMode: view.zoomMode, zoom: view.zoom, pageLayout: view.pageLayout })
}

/** Shows the tab's file in Windows Explorer. */
export async function revealTabFile(id: string): Promise<void> {
  const path = useWorkspace.getState().documents[id]?.path
  if (!path) return
  if (!(await window.api.revealInFolder(path))) useWorkspace.getState().notify('warning', 'Folio couldn’t find that file. It may have been moved or deleted.')
}

/** Puts the tab's file path on the clipboard. */
export async function copyTabPath(id: string): Promise<void> {
  const path = useWorkspace.getState().documents[id]?.path
  if (!path) return
  const ok = await window.api.writeClipboardText(path)
  useWorkspace.getState().notify(ok ? 'info' : 'warning', ok ? 'File path copied.' : 'Couldn’t copy the file path. Try again.')
}

/** Adds the tab's file to the starred files, or removes it. */
export async function toggleTabStar(id: string): Promise<void> {
  const workspace = useWorkspace.getState()
  const path = workspace.documents[id]?.path
  if (!path) return
  const pinned = workspace.recents.find((recent) => recent.path === path)?.pinned ?? false
  workspace.setRecents(await window.api.pinRecent(path, !pinned))
}

/** Goes to the nth tab of the strip, counting Home as the first. `9` goes to the last tab. */
export function activateTabNumber(number: number): void {
  const { tabs, setActiveTab } = useWorkspace.getState()
  const tab = number >= 9 ? tabs[tabs.length - 1] : tabs[number - 1]
  if (tab) setActiveTab(tab.id)
}
