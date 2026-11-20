import { create } from 'zustand'

/**
 * State of the command palette (Ctrl+K) and the keyboard shortcuts overlay (Ctrl+/): whether each is showing and what
 * the palette starts with, plus the commands run from it most recently (kept in local storage, newest first).
 */

interface PaletteState {
  open: boolean
  /** What the box starts with: empty, or a prefix such as ">" or "#". */
  initial: string
  shortcutsOpen: boolean
}

export const usePalette = create<PaletteState>(() => ({ open: false, initial: '', shortcutsOpen: false }))

export const openPalette = (initial = ''): void => usePalette.setState({ open: true, initial, shortcutsOpen: false })
export const closePalette = (): void => usePalette.setState({ open: false })
export const togglePalette = (): void => (usePalette.getState().open ? closePalette() : openPalette())
export const openShortcuts = (): void => usePalette.setState({ shortcutsOpen: true, open: false })
export const closeShortcuts = (): void => usePalette.setState({ shortcutsOpen: false })

// --- Recent commands --------------------------------------------------------------

const KEY = 'folio.recent-commands'
const MAX_RECENT = 8

export function recentCommandIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (Array.isArray(parsed)) return parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT)
  } catch {
    // None remembered.
  }
  return []
}

/** Puts a command at the front of the recent list. */
export function rememberCommand(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([id, ...recentCommandIds().filter((existing) => existing !== id)].slice(0, MAX_RECENT)))
  } catch {
    // Not remembered.
  }
}
