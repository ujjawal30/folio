import { create } from 'zustand'
import { PAGE_UNITS, type PageUnit } from './measure'

/** Whether the Preferences dialog is showing. */
export const usePreferencesDialog = create<{ open: boolean }>(() => ({ open: false }))
export const openPreferences = (): void => usePreferencesDialog.setState({ open: true })
export const closePreferences = (): void => usePreferencesDialog.setState({ open: false })

export type DefaultZoom = 'fit-width' | 'fit-page' | 'actual'

/** What the app remembers about how the user likes things. Saved on this PC, not in any PDF. */
export interface Settings {
  /** Unit for page sizes (the size badge) and the page side of the Measure scale. */
  units: PageUnit
  /** How a document is zoomed when it opens. */
  defaultZoom: DefaultZoom
  /** Whether a document opens with two pages side by side. */
  defaultLayout: 'single' | 'two'
  /** The page size shown at the bottom left of the page area. */
  showSizeBadge: boolean
}

export const DEFAULT_SETTINGS: Settings = { units: 'in', defaultZoom: 'fit-width', defaultLayout: 'single', showSizeBadge: true }

const STORAGE_KEY = 'folio.settings'

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Settings>
    return {
      units: PAGE_UNITS.includes(saved.units as PageUnit) ? (saved.units as PageUnit) : DEFAULT_SETTINGS.units,
      defaultZoom: ['fit-width', 'fit-page', 'actual'].includes(saved.defaultZoom as string) ? (saved.defaultZoom as DefaultZoom) : DEFAULT_SETTINGS.defaultZoom,
      defaultLayout: saved.defaultLayout === 'two' ? 'two' : 'single',
      showSizeBadge: saved.showSizeBadge !== false
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

interface SettingsStore {
  settings: Settings
  set(patch: Partial<Settings>): void
  reset(): void
}

export const useSettings = create<SettingsStore>((set, get) => {
  const save = (settings: Settings): void => {
    set({ settings })
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // The setting still applies for this session.
    }
  }
  return { settings: load(), set: (patch) => save({ ...get().settings, ...patch }), reset: () => save(DEFAULT_SETTINGS) }
})

const POINTS_PER_UNIT: Record<PageUnit, number> = { in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pt: 1 }

/** "8.50 x 11.00 in" for a page of this size in points. */
export function formatPageSize(widthPt: number, heightPt: number, unit: PageUnit): string {
  const digits = unit === 'pt' ? 0 : unit === 'mm' ? 0 : 2
  const k = POINTS_PER_UNIT[unit]
  return `${(widthPt / k).toFixed(digits)} x ${(heightPt / k).toFixed(digits)} ${unit}`
}
