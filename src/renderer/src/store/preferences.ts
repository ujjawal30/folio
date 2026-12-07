import { create } from 'zustand'
import { useWorkspace } from './workspace'
import { PAGE_UNITS, type PageUnit } from './measure'

/** The sections of the Settings tab. */
export const SETTINGS_SECTIONS = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'viewing', label: 'Viewing' },
  { id: 'units', label: 'Units' },
  { id: 'tools', label: 'Tools' },
  { id: 'files', label: 'Files' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'trust', label: 'Trust and signatures' },
  { id: 'about', label: 'About' }
] as const
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id']

/** Which section the Settings tab is showing. */
export const useSettingsPage = create<{ section: SettingsSection }>(() => ({ section: 'appearance' }))

/** Opens the Settings tab (at a section, if asked). The tab is a singleton, so asking again goes to the one that is open. */
export function openSettings(section?: SettingsSection): void {
  if (section) useSettingsPage.setState({ section })
  useWorkspace.getState().openSettingsTab()
}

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
  /** Reopen the documents that were open when Folio was last closed. */
  restoreSession: boolean
  /** Keys the user has moved: command id to the new shortcut ("Ctrl+Shift+K"). The others keep their own. */
  shortcuts: Record<string, string>
  /** Play no animations, whatever Windows says. */
  reduceMotion: boolean
}

export const DEFAULT_SETTINGS: Settings = { units: 'in', defaultZoom: 'fit-width', defaultLayout: 'single', showSizeBadge: true, restoreSession: true, shortcuts: {}, reduceMotion: false }

const STORAGE_KEY = 'folio.settings'

/** Keeps only entries that are a command id with a shortcut written as text (a damaged file must not break the keys). */
function cleanShortcuts(value: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (value && typeof value === 'object') {
    for (const [id, combo] of Object.entries(value as Record<string, unknown>)) if (typeof combo === 'string' && combo.length > 0 && combo.length < 40) out[id] = combo
  }
  return out
}

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Settings>
    return {
      units: PAGE_UNITS.includes(saved.units as PageUnit) ? (saved.units as PageUnit) : DEFAULT_SETTINGS.units,
      defaultZoom: ['fit-width', 'fit-page', 'actual'].includes(saved.defaultZoom as string) ? (saved.defaultZoom as DefaultZoom) : DEFAULT_SETTINGS.defaultZoom,
      defaultLayout: saved.defaultLayout === 'two' ? 'two' : 'single',
      showSizeBadge: saved.showSizeBadge !== false,
      restoreSession: saved.restoreSession !== false,
      shortcuts: cleanShortcuts(saved.shortcuts),
      reduceMotion: saved.reduceMotion === true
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

export const POINTS_PER_UNIT: Record<PageUnit, number> = { in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pt: 1 }

/** "8.50 x 11.00 in" for a page of this size in points. */
export function formatPageSize(widthPt: number, heightPt: number, unit: PageUnit): string {
  const digits = unit === 'pt' ? 0 : unit === 'mm' ? 0 : 2
  const k = POINTS_PER_UNIT[unit]
  return `${(widthPt / k).toFixed(digits)} x ${(heightPt / k).toFixed(digits)} ${unit}`
}
