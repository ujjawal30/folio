import { allCommands } from '../commands/registry'

export interface ShortcutRow {
  keys: string
  label: string
  group: string
}

const GROUPS: Record<string, string> = {
  file: 'File',
  create: 'File',
  save: 'File',
  edit: 'Edit',
  view: 'View',
  window: 'Window',
  help: 'Help',
  pages: 'Pages',
  protect: 'Protect',
  redact: 'Protect',
  sign: 'Forms and signing',
  esign: 'Forms and signing',
  measure: 'Annotate',
  export: 'Convert',
  tool: 'Tools'
}

/** Shortcuts the key handler has that are not commands of their own (tool keys, mode keys, tab keys, mouse and paging keys). */
const EXTRA: ShortcutRow[] = [
  { keys: 'Alt+1 to Alt+7', label: 'Switch mode (Read, Annotate, Edit, Forms and signing, Pages, Protect, Convert)', group: 'Modes and tools' },
  { keys: 'V', label: 'Select tool', group: 'Modes and tools' },
  { keys: 'H', label: 'Pan tool', group: 'Modes and tools' },
  { keys: 'N', label: 'Note tool', group: 'Modes and tools' },
  { keys: 'T', label: 'Text box tool', group: 'Modes and tools' },
  { keys: 'Esc', label: 'Exit the current tool, clear the selection or leave read mode', group: 'Modes and tools' },
  { keys: 'Ctrl+Alt+1 to Ctrl+Alt+9', label: 'Go to tab 1 to 9 (1 is Home, 9 is the last tab)', group: 'Window' },
  { keys: 'Ctrl+G', label: 'Find next (add Shift for previous)', group: 'Edit' },
  { keys: 'Page Down / Page Up', label: 'Next or previous page', group: 'View' },
  { keys: 'Ctrl + mouse wheel', label: 'Zoom', group: 'View' },
  { keys: '?', label: 'Show keyboard shortcuts', group: 'Help' }
]

/** Every keyboard shortcut in the app: the registry's commands that have one, and the extras above. Read from the registry, so it cannot go stale. */
export function shortcutRows(): ShortcutRow[] {
  const rows: ShortcutRow[] = []
  for (const command of allCommands()) {
    if (!command.shortcut) continue
    rows.push({ keys: command.shortcut, label: command.label.replace(/…$/, ''), group: GROUPS[command.id.split('.')[0]] ?? 'Other' })
  }
  return [...rows, ...EXTRA]
}
