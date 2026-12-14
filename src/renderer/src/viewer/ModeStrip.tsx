import { useLayoutEffect, useRef, useState } from 'react'
import { makeStyles, mergeClasses, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger, tokens, Tooltip } from '@fluentui/react-components'
import { Checkmark20Regular, ChevronDown16Regular, MoreHorizontal20Regular } from '@fluentui/react-icons'
import { getCommand, isEnabled, runCommand, useCommandContext, type CommandContext } from '../commands/registry'
import type { ModeEntry, WorkbenchMode } from '../commands/modes'
import { useReadAloud } from '../store/readAloud'
import { clearObjectSelection } from '../store/objectedit'
import { commitText } from '../store/textedit'
import { useWorkspace, type ViewState } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { motion, radius } from '../theme/tokens'
import { STAMPS, useStampChoice } from './markupTools'
import { entryIcon, entryKey, entryLabel } from './modeEntries'
import { closePanelPage, hotkeyOf, isPageToolActive, isViewToolActive, pickPageTool, pickViewTool } from './toolActions'

type PageToolEntry = Extract<ModeEntry, { kind: 'page-tool' }>

/** One thing on a mode's toolbar: a button, a group of drawing tools behind one button, or a rule between groups. */
export type StripItem = { kind: 'button'; entry: ModeEntry } | { kind: 'split'; id: string; label: string; entries: PageToolEntry[] } | { kind: 'divider'; id: string }

const BUTTON_WIDTH = 36
const SPLIT_WIDTH = 60
const DIVIDER_WIDTH = 11
const MORE_WIDTH = 42

/**
 * The toolbar items of a mode. A group with three or more drawing tools (markup, shapes, the fill-in marks) becomes one
 * split button showing the tool last used, with the rest in its menu, as the quick palette did; everything else is a
 * button of its own. Groups are told apart by a thin rule.
 */
export function buildStripItems(mode: WorkbenchMode): StripItem[] {
  const items: StripItem[] = []
  mode.groups.forEach((group, index) => {
    if (index > 0) items.push({ kind: 'divider', id: `divider-${group.id}` })
    const tools = group.entries.filter((entry): entry is PageToolEntry => entry.kind === 'page-tool')
    const asSplit = tools.length >= 3
    if (asSplit) items.push({ kind: 'split', id: group.id, label: group.label, entries: tools })
    for (const entry of group.entries) {
      if (asSplit && entry.kind === 'page-tool') continue
      items.push({ kind: 'button', entry })
    }
  })
  return items
}

const widthOf = (item: StripItem): number => (item.kind === 'button' ? BUTTON_WIDTH : item.kind === 'split' ? SPLIT_WIDTH : DIVIDER_WIDTH)

/** How many items fit in `available` pixels, leaving room for the More button when some do not. */
export function fitCount(items: StripItem[], available: number): number {
  const total = items.reduce((sum, item) => sum + widthOf(item), 0)
  if (total <= available) return items.length
  let used = MORE_WIDTH
  let count = 0
  for (const item of items) {
    if (used + widthOf(item) > available) break
    used += widthOf(item)
    count++
  }
  // Do not end the visible part on a rule.
  while (count > 0 && items[count - 1].kind === 'divider') count--
  return count
}

const useStyles = makeStyles({
  strip: { display: 'flex', alignItems: 'center', gap: '2px', flex: 1, minWidth: 0, overflow: 'hidden' },
  button: {
    position: 'relative',
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: '34px',
    height: '32px',
    padding: 0,
    border: 'none',
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed },
    ':disabled': { color: tokens.colorNeutralForegroundDisabled, cursor: 'default', backgroundColor: 'transparent' },
    '& svg': { width: '20px', height: '20px' }
  },
  // On: the tool the next click on the page uses, or the mode, panel or form a command opened. One look for all of them.
  pressed: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1 },
  split: { display: 'flex', alignItems: 'center', flexShrink: 0 },
  chevron: { width: '18px', borderRadius: `0 ${radius.control} ${radius.control} 0`, '& svg': { width: '12px', height: '12px' } },
  splitMain: { borderRadius: `${radius.control} 0 0 ${radius.control}` },
  divider: { flexShrink: 0, width: '1px', height: '22px', margin: '0 5px', backgroundColor: surfaces.stroke }
})

/**
 * When a command's button shows as pressed: while the mode, tool, panel or form it started is the one in use. Exactly one
 * button of a strip answers for what is open; a Redact form, for one, is not also "Redact text and images".
 */
const COMMAND_ON: Record<string, (view: ViewState) => boolean> = {
  // Find is the third way to mark, beside the two tools: on while the Redact panel is on Find (not just open).
  'redact.find': (v) => v.leftPanel === 'redact' && v.openForm === 'redact-find',
  'edit.text': (v) => v.mode === 'edit' && v.tool === 'edit-text',
  'edit.addText': (v) => v.mode === 'edit' && v.tool === 'edit-add-text',
  'measure.distance': (v) => v.mode === 'measure' && v.tool === 'measure-distance',
  'measure.perimeter': (v) => v.mode === 'measure' && v.tool === 'measure-perimeter',
  'measure.area': (v) => v.mode === 'measure' && v.tool === 'measure-area',
  'protect.password': (v) => v.leftPanel === 'protect' && v.openForm !== 'sanitize',
  'protect.sanitize': (v) => v.leftPanel === 'protect' && v.openForm === 'sanitize',
  'save.reduced': (v) => v.leftPanel === 'compress',
  // Convert: each format's button is on while the panel is on that format.
  'export.word': (v) => v.leftPanel === 'convert' && v.openForm === 'docx',
  'export.powerpoint': (v) => v.leftPanel === 'convert' && v.openForm === 'pptx',
  'export.excel': (v) => v.leftPanel === 'convert' && v.openForm === 'xlsx',
  'export.images': (v) => v.leftPanel === 'convert' && v.openForm === 'images',
  'export.text': (v) => v.leftPanel === 'convert' && v.openForm === 'txt',
  'pages.organize': (v) => v.organize
}

/** The panel a `tool.<id>` command opens, where it is not named after the tool. */
const TOOL_PANEL: Record<string, string> = { export: 'convert', 'fill-sign': 'esign' }

/** Whether an entry is on: the tool in use, or the mode or panel the command opened. */
export function isEntryOn(entry: ModeEntry, view: ViewState, reading: boolean): boolean {
  switch (entry.kind) {
    case 'page-tool':
      return isPageToolActive(view, entry.tool, entry.mode)
    case 'view-tool':
      return isViewToolActive(view, entry.action)
    case 'form':
      return view.leftPanel === 'edit' && view.openForm === entry.form
    case 'command': {
      if (entry.id === 'view.readAloud') return reading
      if (COMMAND_ON[entry.id]) return COMMAND_ON[entry.id](view)
      if (entry.id.startsWith('tool.')) {
        const tool = entry.id.slice(5)
        return view.leftPanel === (TOOL_PANEL[tool] ?? tool)
      }
      return COMMAND_ON[entry.id]?.(view) ?? false
    }
  }
}

/** Entries that open a page of a tool's panel (a form, or a tool's panel) rather than arm a tool: choosing one that is on puts it away. */
const PANEL_PAGE_COMMANDS = new Set(['protect.password', 'protect.sanitize', 'pages.organize', 'save.reduced', 'export.word', 'export.powerpoint', 'export.excel', 'export.images', 'export.text'])
const isPanelPage = (entry: ModeEntry): boolean => entry.kind === 'form' || (entry.kind === 'command' && (entry.id.startsWith('tool.') || PANEL_PAGE_COMMANDS.has(entry.id)))

/** Commands that arm a tool of a mode (Edit, Measure): choosing the one that is on puts it away, as for any page tool. */
const ARMED_COMMANDS = new Set(['edit.text', 'edit.addText', 'measure.distance', 'measure.perimeter', 'measure.area'])

/** What choosing an entry does. */
export function activateEntry(tabId: string, entry: ModeEntry, ctx: CommandContext): void {
  const current = useWorkspace.getState().views[tabId]
  if (current && isPanelPage(entry) && isEntryOn(entry, current, false)) {
    closePanelPage(tabId)
    return
  }
  if (current && entry.kind === 'command' && ARMED_COMMANDS.has(entry.id) && isEntryOn(entry, current, false)) {
    pickViewTool(tabId, 'select')
    return
  }
  switch (entry.kind) {
    case 'command':
      runCommand(entry.id, ctx)
      break
    case 'page-tool':
      pickPageTool(tabId, entry.tool, entry.mode)
      break
    case 'view-tool':
      pickViewTool(tabId, entry.action)
      break
    case 'form':
      // The option forms live in the Edit tool's panel; opening one shows it there in place of the selection's controls, so the
      // text being typed is written and the selection is let go first.
      void commitText().then((done) => {
        if (!done) return
        clearObjectSelection()
        useWorkspace.getState().patchView(tabId, { mode: 'view', tool: 'select', leftPanel: 'edit', openForm: entry.form, readMode: false })
      })
      break
  }
}

function isDisabled(entry: ModeEntry, ctx: CommandContext): boolean {
  if (entry.kind !== 'command') return false
  const command = getCommand(entry.id)
  return !command || !isEnabled(command, ctx)
}

function tooltipOf(entry: ModeEntry): string {
  const parts = [entryLabel(entry)]
  if (entry.kind === 'command') {
    const shortcut = getCommand(entry.id)?.shortcut
    if (shortcut) parts.push(`(${shortcut})`)
  } else if (entry.kind === 'page-tool' || entry.kind === 'view-tool') {
    const key = hotkeyOf(entry)
    if (key) parts.push(`(${key})`)
  }
  return parts.join(' ')
}

/** The toolbar of one mode: its items in a row, and the ones that do not fit behind a More menu. */
export function ModeStrip({ tabId, mode }: { tabId: string; mode: WorkbenchMode }): React.JSX.Element | null {
  const styles = useStyles()
  const ctx = useCommandContext()
  const view = useWorkspace((s) => s.views[tabId])
  const reading = useReadAloud((s) => s.tabId === tabId)
  const stamp = useStampChoice((s) => s.stamp)
  const setStamp = useStampChoice((s) => s.setStamp)
  const [available, setAvailable] = useState(10_000)
  const [last, setLast] = useState<Record<string, string>>({})
  const ref = useRef<HTMLDivElement>(null)
  const items = buildStripItems(mode)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = (): void => setAvailable(element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  if (!view) return null
  const shownCount = fitCount(items, available)
  const visible = items.slice(0, shownCount)
  const hidden = items.slice(shownCount).filter((item) => item.kind !== 'divider')
  const keepFocus = (event: React.MouseEvent): void => event.preventDefault()

  const entryButton = (entry: ModeEntry): React.JSX.Element => {
    const on = isEntryOn(entry, view, reading)
    return (
      <Tooltip key={entryKey(entry)} content={tooltipOf(entry)} relationship="label" positioning="below">
        <button
          type="button"
          className={mergeClasses(styles.button, on && styles.pressed)}
          data-entry={entryKey(entry)}
          aria-label={entryLabel(entry)}
          aria-pressed={on}
          disabled={isDisabled(entry, ctx)}
          onMouseDown={keepFocus}
          onClick={() => activateEntry(tabId, entry, ctx)}
        >
          {entryIcon(entry)}
        </button>
      </Tooltip>
    )
  }

  const stampMenu = (entry: PageToolEntry, group: string): React.JSX.Element => (
    <Menu key={entryKey(entry)} positioning={{ position: 'after', align: 'start', offset: 8 }}>
      <MenuTrigger disableButtonEnhancement>
        <MenuItem data-entry={entryKey(entry)} icon={entryIcon(entry)} secondaryContent={isPageToolActive(view, entry.tool, entry.mode) ? <Checkmark20Regular /> : undefined}>
          {entry.label}
        </MenuItem>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {STAMPS.map((name) => (
            <MenuItem
              key={name}
              secondaryContent={isPageToolActive(view, entry.tool, entry.mode) && name === stamp ? <Checkmark20Regular /> : undefined}
              onClick={() => {
                setStamp(name)
                setLast((current) => ({ ...current, [group]: entryKey(entry) }))
                activateEntry(tabId, entry, ctx)
              }}
            >
              {name}
            </MenuItem>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  )

  const splitItem = (item: Extract<StripItem, { kind: 'split' }>): React.JSX.Element => {
    const active = item.entries.find((entry) => isPageToolActive(view, entry.tool, entry.mode))
    const shown = active ?? item.entries.find((entry) => entryKey(entry) === last[item.id]) ?? item.entries[0]
    return (
      <div key={item.id} className={styles.split} role="group" aria-label={item.label} data-split={item.id} data-group-entries={item.entries.map(entryKey).join(' ')}>
        <Tooltip content={tooltipOf(shown)} relationship="label" positioning="below">
          <button
            type="button"
            className={mergeClasses(styles.button, styles.splitMain, !!active && styles.pressed)}
            data-entry={entryKey(shown)}
            aria-label={entryLabel(shown)}
            aria-pressed={!!active}
            onMouseDown={keepFocus}
            onClick={() => {
              setLast((current) => ({ ...current, [item.id]: entryKey(shown) }))
              activateEntry(tabId, shown, ctx)
            }}
          >
            {entryIcon(shown)}
          </button>
        </Tooltip>
        <Menu positioning={{ position: 'below', align: 'start' }}>
          <MenuTrigger disableButtonEnhancement>
            <button type="button" className={mergeClasses(styles.button, styles.chevron, !!active && styles.pressed)} aria-label={`${item.label}: more tools`} onMouseDown={keepFocus}>
              <ChevronDown16Regular />
            </button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {item.entries.map((entry) =>
                entry.tool === 'stamp' ? (
                  stampMenu(entry, item.id)
                ) : (
                  <MenuItem
                    key={entryKey(entry)}
                    data-entry={entryKey(entry)}
                    icon={entryIcon(entry)}
                    secondaryContent={isPageToolActive(view, entry.tool, entry.mode) ? <Checkmark20Regular /> : undefined}
                    onClick={() => {
                      setLast((current) => ({ ...current, [item.id]: entryKey(entry) }))
                      activateEntry(tabId, entry, ctx)
                    }}
                  >
                    {entry.label}
                  </MenuItem>
                )
              )}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    )
  }

  return (
    <div ref={ref} className={styles.strip} role="toolbar" aria-label={`${mode.label} tools`} data-strip={mode.id}>
      {visible.map((item) => (item.kind === 'divider' ? <span key={item.id} className={styles.divider} role="separator" aria-orientation="vertical" /> : item.kind === 'split' ? splitItem(item) : entryButton(item.entry)))}
      {hidden.length > 0 && (
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="More tools" relationship="label" positioning="below">
              <button type="button" className={styles.button} aria-label={`More ${mode.label} tools`} data-overflow="true" onMouseDown={keepFocus}>
                <MoreHorizontal20Regular />
              </button>
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {hidden.map((item, index) => {
                const entries: ModeEntry[] = item.kind === 'split' ? item.entries : item.kind === 'button' ? [item.entry] : []
                return (
                  <span key={index}>
                    {index > 0 && item.kind === 'split' && <MenuDivider />}
                    {entries.map((entry) => (
                      <MenuItem
                        key={entryKey(entry)}
                        data-entry={entryKey(entry)}
                        icon={entryIcon(entry)}
                        disabled={isDisabled(entry, ctx)}
                        secondaryContent={isEntryOn(entry, view, reading) ? <Checkmark20Regular /> : undefined}
                        onClick={() => activateEntry(tabId, entry, ctx)}
                      >
                        {entryLabel(entry)}
                      </MenuItem>
                    ))}
                  </span>
                )
              })}
            </MenuList>
          </MenuPopover>
        </Menu>
      )}
    </div>
  )
}
