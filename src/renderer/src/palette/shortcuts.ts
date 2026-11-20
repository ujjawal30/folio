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
  sign: 'Forms & Sign',
  esign: 'Forms & Sign',
  measure: 'Annotate',
  export: 'Convert',
  tool: 'Tools'
}

/** Shortcuts the key handler has that are not commands of their own (tool keys, mode keys, tab keys, mouse and paging keys). */
const EXTRA: ShortcutRow[] = [
  { keys: 'Alt+1 to Alt+7', label: 'Show a mode: Read, Annotate, Edit, Forms & Sign, Pages, Protect, Convert', group: 'Modes and tools' },
  { keys: 'V', label: 'Select tool', group: 'Modes and tools' },
  { keys: 'H', label: 'Pan tool', group: 'Modes and tools' },
  { keys: 'N', label: 'Add a comment', group: 'Modes and tools' },
  { keys: 'T', label: 'Add text comment', group: 'Modes and tools' },
  { keys: 'Esc', label: 'Put the tool, the selection or read mode away', group: 'Modes and tools' },
  { keys: 'Ctrl+Alt+1 to Ctrl+Alt+9', label: 'Go to a tab (Home is 1, 9 is the last)', group: 'Window' },
  { keys: 'Ctrl+G', label: 'Find next (Shift: previous)', group: 'Edit' },
  { keys: 'Page Down / Page Up', label: 'Next or previous page', group: 'View' },
  { keys: 'Ctrl + mouse wheel', label: 'Zoom', group: 'View' },
  { keys: '?', label: 'Show this list', group: 'Help' }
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
