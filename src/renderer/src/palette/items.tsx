import { Document20Regular, DocumentOnePage20Regular, Search20Regular, Settings20Regular } from '@fluentui/react-icons'
import type { RecentFile } from '@shared/ipc'
import { visibleTools } from '@shared/tools'
import { MODES, modeOf } from '../commands/modes'
import { allCommands, getCommand, isEnabled, runCommand, type Command, type CommandContext } from '../commands/registry'
import { CommandIcon } from '../commands/icons'
import { launchTool, openPaths, openSearch, runSearch } from '../store/actions'
import { useSettings } from '../store/preferences'
import { useWorkspace } from '../store/workspace'
import { chooseAccentSource, chooseThemeSource, useAppearance } from '../theme/appearance'
import { FOLIO_ACCENT_NAME } from '../theme/brand'
import { useDensity } from '../theme/tokens'
import { ToolIcon } from '../tools/toolIcons'
import type { OutlineItem } from '../engine/types'
import { scoreAny, scoreText } from './match'

export type PaletteSection = 'recent' | 'pages' | 'commands' | 'tools' | 'files' | 'settings' | 'bookmarks' | 'search'

/** The order sections are shown in, and their headings. */
export const SECTIONS: { id: PaletteSection; title: string }[] = [
  { id: 'recent', title: 'Recent' },
  { id: 'pages', title: 'Go to' },
  { id: 'commands', title: 'Commands' },
  { id: 'tools', title: 'Tools' },
  { id: 'files', title: 'Files' },
  { id: 'settings', title: 'Settings' },
  { id: 'bookmarks', title: 'Bookmarks' },
  { id: 'search', title: 'In this document' }
]

export interface PaletteItem {
  /** Unique, and written on the row as `data-item`: `command:pages.delete`, `tool:compress`, `file:C:\...`, `page:3`, ... */
  key: string
  section: PaletteSection
  title: string
  /** The grey line: where the command lives, what a tool does, the folder of a file. */
  detail?: string
  shortcut?: string
  icon: React.ReactNode
  /** Set when it cannot be run now: the reason is shown instead of the detail, and Enter does nothing. */
  disabledReason?: string
  score: number
  run(): void
}

export interface FlatBookmark {
  title: string
  page: number
  trail: string
}

/** Flattens a document's bookmarks into a list, each with the titles above it ("Chapter 2 > Results"). */
export function flattenOutline(items: OutlineItem[], trail: string[] = []): FlatBookmark[] {
  const flat: FlatBookmark[] = []
  for (const item of items) {
    if (item.page !== null) flat.push({ title: item.title, page: item.page, trail: trail.join(' › ') })
    flat.push(...flattenOutline(item.children, [...trail, item.title]))
  }
  return flat
}

const REASONS: Record<string, string> = {
  'edit.undo': 'Nothing to undo',
  'edit.redo': 'Nothing to redo',
  'file.save': 'No unsaved changes',
  'redact.apply': 'Mark something for redaction first',
  'view.previousView': 'No earlier view',
  'view.coverPage': 'Switch to two-page view first',
  'window.reopenClosedTab': 'No closed tab to reopen'
}

/** Why a command cannot run now, or undefined if it can. */
export function disabledReason(command: Command, ctx: CommandContext): string | undefined {
  if (isEnabled(command, ctx)) return undefined
  if (command.needsDocument && !ctx.hasDocument) return 'Open a PDF first'
  return REASONS[command.id] ?? 'Not available right now'
}

const MODE_LABELS = new Map(MODES.map((mode) => [mode.id, mode.label]))
const GROUP_NAMES: Record<string, string> = { file: 'File', create: 'Create', save: 'Save as', edit: 'Edit', view: 'View', window: 'Window', help: 'Help', export: 'Export', sign: 'Sign', esign: 'Sign' }

/** Where a command lives, for its grey line: its mode, or the menu it is in. */
function whereIs(command: Command): string {
  const mode = modeOf(command.id)
  return mode ? (MODE_LABELS.get(mode) ?? '') : (GROUP_NAMES[command.id.split('.')[0]] ?? '')
}

const folderName = (path: string): string => {
  const folder = path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')))
  return folder.slice(Math.max(folder.lastIndexOf('\\'), folder.lastIndexOf('/')) + 1) || folder
}

function commandItem(command: Command, ctx: CommandContext, score: number, section: PaletteSection = 'commands'): PaletteItem {
  return {
    key: `command:${command.id}`,
    section,
    title: command.label,
    detail: whereIs(command),
    shortcut: command.shortcut,
    icon: <CommandIcon command={command.id} />,
    disabledReason: disabledReason(command, ctx),
    score,
    run: () => runCommand(command.id, ctx)
  }
}

function fileItem(file: RecentFile, score: number, section: PaletteSection = 'files'): PaletteItem {
  return { key: `file:${file.path}`, section, title: file.name, detail: folderName(file.path), icon: <Document20Regular />, score, run: () => void openPaths([file.path]) }
}

/** The settings you can change from the palette, each a plain choice with the current one marked. */
function settingChoices(): { key: string; title: string; current: boolean; run(): void }[] {
  const appearance = useAppearance.getState().appearance
  const density = useDensity.getState().density
  const restore = useSettings.getState().settings.restoreSession
  return [
    { key: 'theme:system', title: 'Theme: match Windows', current: appearance.themeSource === 'system', run: () => void chooseThemeSource('system') },
    { key: 'theme:light', title: 'Theme: light', current: appearance.themeSource === 'light', run: () => void chooseThemeSource('light') },
    { key: 'theme:dark', title: 'Theme: dark', current: appearance.themeSource === 'dark', run: () => void chooseThemeSource('dark') },
    { key: 'accent:folio', title: `Accent color: ${FOLIO_ACCENT_NAME}`, current: appearance.accentSource === 'folio', run: () => void chooseAccentSource('folio') },
    { key: 'accent:system', title: 'Accent color: match Windows accent', current: appearance.accentSource === 'system', run: () => void chooseAccentSource('system') },
    { key: 'density:comfortable', title: 'Density: comfortable', current: density === 'comfortable', run: () => useDensity.getState().set('comfortable') },
    { key: 'density:compact', title: 'Density: compact', current: density === 'compact', run: () => useDensity.getState().set('compact') },
    { key: 'session:on', title: 'Reopen documents at startup: on', current: restore, run: () => useSettings.getState().set({ restoreSession: true }) },
    { key: 'session:off', title: 'Reopen documents at startup: off', current: !restore, run: () => useSettings.getState().set({ restoreSession: false }) }
  ]
}

export interface BuildInput {
  query: string
  ctx: CommandContext
  files: RecentFile[]
  recentCommands: string[]
  /** The document's bookmarks, or null while they have not been read (or there is no document). */
  bookmarks: FlatBookmark[] | null
  pageCount: number
}

export interface BuildResult {
  items: PaletteItem[]
  /** A line to show when there is nothing to list ("This document has no bookmarks"). */
  note?: string
}

/**
 * Works out what the palette lists for what was typed. A first character picks one kind of result: `>` commands only,
 * `@` bookmarks, `#` a page, `/` a search in the document. Otherwise it is everything, by section: commands, tools,
 * files, settings, and a page number or a search of the document when that makes sense. With nothing typed it offers the
 * commands and files used most recently.
 */
export function buildPaletteItems({ query, ctx, files, recentCommands, bookmarks, pageCount }: BuildInput): BuildResult {
  const prefix = query[0] && '>@#/'.includes(query[0]) ? query[0] : ''
  const body = (prefix ? query.slice(1) : query).trim()
  const items: PaletteItem[] = []
  const tabId = ctx.tabId

  const pageItem = (n: number): PaletteItem => ({
    key: `page:${n}`,
    section: 'pages',
    title: `Go to page ${n}`,
    detail: `of ${pageCount}`,
    icon: <DocumentOnePage20Regular />,
    score: 1000,
    run: () => useWorkspace.getState().scrollToPage(tabId, n - 1)
  })
  const searchItem = (): PaletteItem => ({
    key: 'search:document',
    section: 'search',
    title: `Find “${body}” in this document`,
    detail: 'Search the document’s text',
    icon: <Search20Regular />,
    score: 0,
    run: () => {
      openSearch(tabId)
      runSearch(tabId, body, false)
    }
  })

  if (prefix === '#') {
    const n = Number.parseInt(body, 10)
    if (!ctx.hasDocument) return { items, note: 'Open a PDF to go to a page' }
    if (Number.isFinite(n) && n >= 1 && n <= pageCount) items.push(pageItem(n))
    return { items, note: items.length === 0 ? `Type a page number from 1 to ${pageCount}` : undefined }
  }

  if (prefix === '/') {
    if (!ctx.hasDocument) return { items, note: 'Open a PDF to search it' }
    if (body) items.push(searchItem())
    return { items, note: body ? undefined : 'Type to search this document' }
  }

  if (prefix === '@') {
    if (!ctx.hasDocument) return { items, note: 'Open a PDF to see its bookmarks' }
    if (bookmarks === null) return { items, note: 'Reading the bookmarks…' }
    for (const bookmark of bookmarks) {
      const score = scoreAny([bookmark.title, bookmark.trail], body)
      if (score > 0)
        items.push({
          key: `bookmark:${bookmark.page}:${bookmark.title}`,
          section: 'bookmarks',
          title: bookmark.title,
          detail: `Page ${bookmark.page + 1}${bookmark.trail ? ` · ${bookmark.trail}` : ''}`,
          icon: <DocumentOnePage20Regular />,
          score,
          run: () => useWorkspace.getState().scrollToPage(tabId, bookmark.page)
        })
    }
    return { items: finish(items, 60), note: bookmarks.length === 0 ? 'This document has no bookmarks' : items.length === 0 ? 'No bookmark matches' : undefined }
  }

  const commandPool = allCommands().filter((command) => !command.id.startsWith('tool.'))

  if (prefix === '>') {
    for (const command of commandPool) {
      const score = scoreAny([command.label, whereIs(command)], body)
      if (score > 0) items.push(commandItem(command, ctx, score))
    }
    return { items: finish(items, 60), note: items.length === 0 ? 'No command matches' : undefined }
  }

  // Nothing typed: what you used last.
  if (body === '') {
    for (const id of recentCommands) {
      const command = getCommand(id)
      if (command) items.push(commandItem(command, ctx, 100 - items.length, 'recent'))
    }
    files.slice(0, 4).forEach((file, index) => items.push(fileItem(file, 50 - index, 'recent')))
    return { items, note: items.length === 0 ? 'Type to search commands, tools and files' : undefined }
  }

  // Everything.
  const asPage = /^\d+$/.test(body) ? Number.parseInt(body, 10) : 0
  if (ctx.hasDocument && asPage >= 1 && asPage <= pageCount) items.push(pageItem(asPage))
  for (const command of commandPool) {
    const score = scoreAny([command.label, whereIs(command)], body)
    if (score > 0) items.push(commandItem(command, ctx, score))
  }
  for (const tool of visibleTools()) {
    const score = Math.max(scoreText(tool.title, body), scoreText(tool.description, body) * 0.6)
    if (score > 0)
      items.push({ key: `tool:${tool.id}`, section: 'tools', title: tool.title, detail: tool.description, icon: <ToolIcon id={tool.id} />, score, run: () => launchTool(tool.id) })
  }
  for (const file of files) {
    const score = scoreAny([file.name, folderName(file.path)], body)
    if (score > 0) items.push(fileItem(file, score))
  }
  for (const choice of settingChoices()) {
    const score = scoreAny([choice.title], body)
    if (score > 0) items.push({ key: `setting:${choice.key}`, section: 'settings', title: choice.title, detail: choice.current ? 'Current' : undefined, icon: <Settings20Regular />, score, run: choice.run })
  }
  if (bookmarks) {
    for (const bookmark of bookmarks) {
      const score = scoreAny([bookmark.title], body)
      if (score > 0)
        items.push({
          key: `bookmark:${bookmark.page}:${bookmark.title}`,
          section: 'bookmarks',
          title: bookmark.title,
          detail: `Page ${bookmark.page + 1}${bookmark.trail ? ` · ${bookmark.trail}` : ''}`,
          icon: <DocumentOnePage20Regular />,
          score,
          run: () => useWorkspace.getState().scrollToPage(tabId, bookmark.page)
        })
    }
  }
  if (ctx.hasDocument) items.push(searchItem())
  return { items: finish(items), note: items.length === 0 ? 'No results' : undefined }
}

const LIMITS: Record<PaletteSection, number> = { recent: 12, pages: 1, commands: 8, tools: 5, files: 5, settings: 5, bookmarks: 3, search: 1 }

/** Sorts a result list into its sections (best first within each), keeping each section to its limit unless `limit` is given. */
function finish(items: PaletteItem[], limit?: number): PaletteItem[] {
  const out: PaletteItem[] = []
  for (const section of SECTIONS) {
    const inSection = items.filter((item) => item.section === section.id).sort((a, b) => b.score - a.score)
    out.push(...inSection.slice(0, limit ?? LIMITS[section.id]))
  }
  return out
}
