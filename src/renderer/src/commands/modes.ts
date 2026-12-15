import type { PanelFormId } from '@shared/tools'
import type { ToolId, ToolMode } from '../viewer/markupTools'

/**
 * The workbench modes, as data: which tools and commands each mode's toolbar
 * shows. Nothing here defines a feature. Entries name commands that already exist in `registry.ts`, tools that
 * the page tools list in `shared/tools` and `markupTools` already place on the page, or option forms that tool panels already hold. The parity test
 * (`test/e2e/scenarios/00-parity.mjs`) checks that every command and every tool in the app is placed somewhere
 * in this file, in the app menu, or on the palette-only list, so a redesign cannot silently drop a feature.
 */

export type WorkbenchModeId = 'read' | 'annotate' | 'edit' | 'forms' | 'pages' | 'protect' | 'convert'

export type ModeEntry =
  /** A command from the registry (including `tool.<id>`, which opens a tool). */
  | { kind: 'command'; id: string }
  /** A tool that draws on the page: picking it sets the tool (and mode) the way the quick palette does. */
  | { kind: 'page-tool'; tool: ToolId; mode: Exclude<ToolMode, 'view'>; label: string }
  /** Changes what the pointer does without a mode: select, pan, marquee zoom, snapshot. */
  | { kind: 'view-tool'; action: 'select' | 'pan' | 'zoom' | 'snapshot'; label: string }
  /** An option form a tool panel holds in place (these have no registry command of their own). */
  | { kind: 'form'; form: PanelFormId; label: string }

export interface ModeGroup {
  id: string
  label: string
  entries: ModeEntry[]
}

export interface WorkbenchMode {
  id: WorkbenchModeId
  label: string
  groups: ModeGroup[]
}

const cmd = (id: string): ModeEntry => ({ kind: 'command', id })
const pageTool = (tool: ToolId, label: string, mode: Exclude<ToolMode, 'view'> = 'comment'): ModeEntry => ({ kind: 'page-tool', tool, mode, label })
const viewTool = (action: 'select' | 'pan' | 'zoom' | 'snapshot', label: string): ModeEntry => ({ kind: 'view-tool', action, label })
const form = (id: PanelFormId, label: string): ModeEntry => ({ kind: 'form', form: id, label })

export const MODES: WorkbenchMode[] = [
  {
    id: 'read',
    label: 'Read',
    groups: [
      { id: 'pointer', label: 'Pointer', entries: [viewTool('select', 'Select'), viewTool('pan', 'Pan'), viewTool('zoom', 'Zoom to area'), viewTool('snapshot', 'Snapshot')] },
      { id: 'reading', label: 'Reading', entries: [cmd('view.readAloud'), cmd('view.readMode'), cmd('view.fullScreen'), cmd('edit.find')] }
    ]
  },
  {
    id: 'annotate',
    label: 'Annotate',
    groups: [
      { id: 'comment', label: 'Comment', entries: [pageTool('note', 'Add note'), pageTool('textbox', 'Add text box')] },
      {
        id: 'markup',
        label: 'Mark up text',
        entries: [pageTool('highlight', 'Highlight'), pageTool('underline', 'Underline'), pageTool('strikeout', 'Strikethrough'), pageTool('squiggly', 'Wavy underline')]
      },
      {
        id: 'draw',
        label: 'Draw',
        entries: [pageTool('pen', 'Pen'), pageTool('line', 'Line'), pageTool('arrow', 'Arrow'), pageTool('rectangle', 'Rectangle'), pageTool('ellipse', 'Ellipse'), pageTool('stamp', 'Stamps')]
      },
      { id: 'measure', label: 'Measure', entries: [cmd('measure.distance'), cmd('measure.perimeter'), cmd('measure.area')] },
      { id: 'review', label: 'Review', entries: [cmd('tool.compare')] }
    ]
  },
  {
    id: 'edit',
    label: 'Edit',
    groups: [
      { id: 'content', label: 'Content', entries: [cmd('edit.text'), cmd('edit.addText'), cmd('edit.image')] },
      {
        id: 'page-content',
        label: 'Page content',
        entries: [
          form('header-footer', 'Header and footer'),
          form('watermark', 'Watermark'),
          form('background', 'Background'),
          form('bates', 'Bates numbering'),
          form('link', 'Add link'),
          form('button', 'Add button'),
          form('attach', 'Attach file')
        ]
      }
    ]
  },
  {
    id: 'forms',
    label: 'Forms & Sign',
    groups: [
      {
        id: 'fill',
        label: 'Fill',
        entries: [
          pageTool('fs-text', 'Type text', 'fillsign'),
          pageTool('fs-check', 'Check mark', 'fillsign'),
          pageTool('fs-cross', 'Cross mark', 'fillsign'),
          pageTool('fs-dot', 'Dot', 'fillsign'),
          pageTool('fs-rect', 'Rectangle', 'fillsign'),
          pageTool('fs-line', 'Line', 'fillsign'),
          pageTool('fs-date', 'Date', 'fillsign')
        ]
      },
      { id: 'sign', label: 'Sign', entries: [pageTool('fs-signature', 'Sign', 'fillsign'), pageTool('fs-initials', 'Initials', 'fillsign'), cmd('sign.digital'), cmd('sign.validate')] },
      { id: 'prepare', label: 'Prepare', entries: [cmd('tool.prepare-form')] }
    ]
  },
  {
    id: 'pages',
    label: 'Pages',
    groups: [
      { id: 'organize', label: 'Organize', entries: [cmd('pages.organize'), cmd('pages.rotateCw'), cmd('pages.rotateCcw'), cmd('pages.delete')] },
      { id: 'insert', label: 'Insert and split', entries: [cmd('pages.insertFromFile'), cmd('pages.replace'), cmd('pages.insertBlank'), cmd('pages.extract'), cmd('pages.split'), cmd('tool.combine')] }
    ]
  },
  {
    id: 'protect',
    label: 'Protect',
    groups: [
      { id: 'secure', label: 'Secure', entries: [cmd('protect.password'), cmd('protect.sanitize')] },
      { id: 'redact', label: 'Redact', entries: [pageTool('redact-text', 'Mark text to redact', 'redact'), pageTool('redact-area', 'Mark area to redact', 'redact'), cmd('redact.find')] },
      { id: 'standards', label: 'Standards', entries: [cmd('save.pdfa')] }
    ]
  },
  {
    id: 'convert',
    label: 'Convert',
    groups: [
      { id: 'export', label: 'Export', entries: [cmd('export.word'), cmd('export.powerpoint'), cmd('export.excel'), cmd('export.images'), cmd('export.text')] },
      { id: 'optimise', label: 'Optimize', entries: [cmd('save.reduced'), cmd('tool.scan-ocr')] },
      { id: 'create', label: 'Create', entries: [cmd('tool.convert-to-pdf'), cmd('create.fromFile'), cmd('create.blank'), cmd('create.scan')] }
    ]
  }
]

/**
 * Tools that have no button of their own, because a button of the strip already does what the tool's launcher does: the
 * launcher (`tool.<id>`) and the button start the same mode, open the same panel or open the same form, so showing both
 * would be two buttons for one job (and both would light up together). Each tool names the entry that stands in for it
 * (an entry key, as `data-entry` writes it). The launcher stays in the registry, on the All tools page, in the palette and
 * in the app menu, and the mode the stand-in is in is the mode that tool belongs to.
 */
export const TOOL_VIA: Record<string, string> = {
  comment: 'tool:note',
  stamp: 'tool:stamp',
  measure: 'command:measure.distance',
  edit: 'command:edit.text',
  organize: 'command:pages.organize',
  protect: 'command:protect.password',
  sanitize: 'command:protect.sanitize',
  redact: 'tool:redact-text',
  standards: 'command:save.pdfa',
  certificates: 'command:sign.digital',
  'fill-sign': 'tool:fs-text',
  compress: 'command:save.reduced',
  export: 'command:export.word',
  'create-pdf': 'command:create.fromFile'
}

/**
 * Commands that live in the window's fixed chrome rather than in a mode: the title bar and app menu, the
 * right end of the workbench bar, the Navigator, and the status bar.
 */
export const CHROME: Record<'appMenu' | 'workbench' | 'navigator' | 'statusBar', string[]> = {
  appMenu: ['file.open', 'file.close', 'file.properties', 'file.preferences', 'file.quit', 'window.home', 'window.allTools', 'window.nextTab', 'window.previousTab', 'window.newTab', 'window.reopenClosedTab', 'window.commandPalette', 'help.shortcuts', 'help.checkForUpdates', 'help.about'],
  workbench: ['file.save', 'file.saveAs', 'file.print', 'edit.undo', 'edit.redo', 'edit.copy', 'edit.find', 'edit.findNext', 'edit.findPrevious'],
  navigator: ['view.pages', 'view.comments', 'view.bookmarks'],
  statusBar: [
    'view.zoomIn',
    'view.zoomOut',
    'view.actualSize',
    'view.fitWidth',
    'view.fitPage',
    'view.fitHeight',
    'view.fitContent',
    'view.singlePage',
    'view.twoPage',
    'view.coverPage',
    'view.scrolling',
    'view.rotateView',
    'view.rotateViewBack',
    'view.previousView'
  ]
}

/**
 * Commands that are reached through the command palette and the tool's own page, not through a button: a reviewed list so
 * none appears by accident. `esign.fill` starts Fill & Sign with nothing chosen; the Forms & Sign toolbar starts it by picking a mark.
 * `redact.mark` starts Redact with Mark text armed; the Protect toolbar offers Mark text and Mark area as the tools themselves. `view.marqueeZoom` and `view.snapshot` are the view tools in the Read strip; their commands are for the palette.
 */
export const PALETTE_ONLY: string[] = ['esign.fill', 'redact.mark', 'redact.apply', 'view.marqueeZoom', 'view.snapshot']

/** A stable key for an entry; the same one `data-entry` carries (`viewer/modeEntries.tsx`). */
export function entryKeyOf(entry: ModeEntry): string {
  switch (entry.kind) {
    case 'command':
      return `command:${entry.id}`
    case 'page-tool':
      return `tool:${entry.tool}`
    case 'view-tool':
      return `view:${entry.action}`
    case 'form':
      return `form:${entry.form}`
  }
}

/** The mode that shows an entry, by its key. */
function modeOfKey(key: string): WorkbenchModeId | undefined {
  for (const mode of MODES) {
    for (const group of mode.groups) {
      if (group.entries.some((entry) => entryKeyOf(entry) === key)) return mode.id
    }
  }
  return undefined
}

/** The mode that shows a command or tool (a tool launcher with no button is in the mode of its stand-in), or undefined for chrome-only and palette-only commands. */
export function modeOf(commandId: string): WorkbenchModeId | undefined {
  const own = modeOfKey(`command:${commandId}`)
  if (own) return own
  const via = commandId.startsWith('tool.') ? TOOL_VIA[commandId.slice(5)] : undefined
  return via ? modeOfKey(via) : undefined
}

/** Every registry command id that this file places, in a mode or in the chrome. */
export function placedCommandIds(): Set<string> {
  const ids = new Set<string>([...PALETTE_ONLY, ...Object.values(CHROME).flat(), ...Object.keys(TOOL_VIA).map((id) => `tool.${id}`)])
  for (const mode of MODES) {
    for (const group of mode.groups) {
      for (const entry of group.entries) if (entry.kind === 'command') ids.add(entry.id)
    }
  }
  return ids
}
