/**
 * The shape of the menus, as data. Items name commands in the registry; the menu component looks up each
 * command's label, shortcut and whether it is available.
 */
export type MenuNode =
  | { kind: 'item'; command: string; label?: string }
  | { kind: 'submenu'; label: string; items: MenuNode[] }
  /** The recently opened files, filled in when the menu is shown. */
  | { kind: 'recents'; label: string }
  | { kind: 'divider' }

const item = (command: string, label?: string): MenuNode => ({ kind: 'item', command, label })
const divider: MenuNode = { kind: 'divider' }

/**
 * The app menu at the right of the title bar. Short on purpose: everything else has a better home (Create under "+", zoom and
 * layout in the status bar, pages/protect/convert in their modes, Window in the tabs, and all of it in the Ctrl+K palette).
 * What stays is what has no other obvious place: file basics, settings, shortcuts and quit (About is in Settings).
 */
export const MAIN_MENU: MenuNode[] = [
  item('file.open'),
  { kind: 'recents', label: 'Open recent files' },
  divider,
  item('file.save'),
  item('file.saveAs'),
  item('file.print'),
  item('file.properties'),
  divider,
  item('file.preferences', 'Settings'),
  item('window.commandPalette'),
  item('help.shortcuts'),
  item('help.checkForUpdates', 'Check for updates…'),
  divider,
  item('file.quit')
]

/** The "+ Create" button next to the tabs. */
export const CREATE_MENU: MenuNode[] = [
  item('create.fromFile'),
  item('create.blank'),
  item('tool.combine', 'Combine files…'),
  item('create.scan', 'Scan a document…')
]
