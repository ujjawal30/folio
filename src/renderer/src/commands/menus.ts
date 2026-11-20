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
const submenu = (label: string, items: MenuNode[]): MenuNode => ({ kind: 'submenu', label, items })

/** The Menu button at the left of the title bar (Acrobat's hamburger menu, minus what this app has no feature for). */
export const MAIN_MENU: MenuNode[] = [
  item('file.open'),
  { kind: 'recents', label: 'Open recent files' },
  submenu('Create', [item('create.fromFile'), item('create.blank'), item('create.scan')]),
  item('tool.combine', 'Combine files'),
  item('window.allTools'),
  divider,
  item('file.save'),
  item('file.saveAs'),
  submenu('Save as other', [item('save.reduced'), item('save.pdfa')]),
  submenu('Export a PDF', [item('export.word'), item('export.powerpoint'), item('export.excel'), item('export.images'), item('export.text')]),
  item('protect.password', 'Protect Using Password'),
  item('file.print'),
  divider,
  submenu('Search', [item('edit.find'), item('edit.findNext'), item('edit.findPrevious')]),
  divider,
  item('edit.copy'),
  submenu('Undo, Redo & more', [item('edit.undo'), item('edit.redo')]),
  divider,
  submenu('View', [
    item('view.zoomIn'),
    item('view.zoomOut'),
    divider,
    item('view.actualSize'),
    item('view.fitWidth'),
    item('view.fitPage'),
    divider,
    item('view.pages'),
    item('view.comments'),
    item('view.bookmarks'),
    divider,
    item('view.singlePage'),
    item('view.twoPage'),
    item('view.coverPage'),
    item('view.scrolling'),
    divider,
    item('view.fitHeight'),
    item('view.fitContent'),
    divider,
    item('view.rotateView'),
    item('view.rotateViewBack'),
    item('view.previousView'),
    item('view.marqueeZoom'),
    item('view.snapshot'),
    divider,
    item('view.readMode'),
    item('view.fullScreen'),
    item('view.readAloud')
  ]),
  // Until the tool panels exist, page operations stay reachable from here.
  submenu('Pages', [
    item('pages.organize'),
    divider,
    item('pages.rotateCw'),
    item('pages.rotateCcw'),
    item('pages.delete'),
    divider,
    item('pages.insertFromFile'),
    item('pages.insertBlank'),
    divider,
    item('pages.extract'),
    item('pages.split')
  ]),
  divider,
  submenu('Window', [item('window.home'), item('window.allTools'), divider, item('window.commandPalette'), divider, item('window.newTab'), item('window.reopenClosedTab'), divider, item('window.nextTab'), item('window.previousTab')]),
  submenu('Help', [item('help.shortcuts'), item('help.about')]),
  item('file.preferences'),
  divider,
  submenu('Protection', [
    item('protect.password'),
    item('protect.sanitize'),
    divider,
    item('redact.mark', 'Mark content for redaction'),
    item('redact.find'),
    item('redact.apply'),
    divider,
    item('sign.digital', 'Sign with a digital ID…')
  ]),
  item('file.properties'),
  item('file.quit')
]

/** The "+ Create" button next to the tabs. */
export const CREATE_MENU: MenuNode[] = [
  item('create.fromFile'),
  item('create.blank'),
  item('tool.combine', 'Combine files…'),
  item('create.scan', 'Scan a document…')
]
