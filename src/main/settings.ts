import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AccentSource, ThemeSource } from '@shared/ipc'

interface Settings {
  themeSource: ThemeSource
  accentSource: AccentSource
  /** Look for a new version when the app starts. */
  autoUpdate: boolean
}

const DEFAULTS: Settings = { themeSource: 'system', accentSource: 'folio', autoUpdate: true }

let cache: Settings | null = null

const settingsPath = (): string => join(app.getPath('userData'), 'settings.json')

/** The saved settings; anything missing or unreadable falls back to its default. */
export function getSettings(): Settings {
  if (cache) return cache
  try {
    const parsed = JSON.parse(readFileSync(settingsPath(), 'utf8')) as Partial<Settings>
    const themeSource = parsed.themeSource === 'light' || parsed.themeSource === 'dark' ? parsed.themeSource : 'system'
    const accentSource: AccentSource = parsed.accentSource === 'system' ? 'system' : 'folio'
    cache = { themeSource, accentSource, autoUpdate: parsed.autoUpdate !== false }
  } catch {
    cache = { ...DEFAULTS }
  }
  return cache
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  cache = { ...getSettings(), ...patch }
  await writeFile(settingsPath(), JSON.stringify(cache), 'utf8')
  return cache
}
