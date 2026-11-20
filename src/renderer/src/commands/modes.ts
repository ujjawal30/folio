import type { PanelFormId } from '@shared/tools'
import type { ToolId, ToolMode } from '../viewer/markupTools'

/**
 * The workbench modes, as data: which tools and commands each mode's toolbar
 * shows. Nothing here defines a feature. Entries name commands that already exist in `registry.ts`, tools that
 * the page tools list in `shared/tools` and `markupTools` already place on the page, or option forms that tool panels already hold. The parity test
 * (`test/ui/scenarios/00-parity.mjs`) checks that every command and every tool in the app is placed somewhere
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
      { id: 'pointer', label: 'Pointer', entries: [viewTool('select', 'Select'), viewTool('pan', 'Pan'), viewTool('zoom', 'Marquee zoom'), viewTool('snapshot', 'Snapshot')] },
      { id: 'reading', label: 'Reading', entries: [cmd('view.readAloud'), cmd('view.readMode'), cmd('view.fullScreen'), cmd('edit.find')] }
    ]
  },
  {
    id: 'annotate',
    label: 'Annotate',
    groups: [
      { id: 'comment', label: 'Comment', entries: [pageTool('note', 'Add a comment'), pageTool('textbox', 'Add text comment'), cmd('tool.comment')] },
      {
        id: 'markup',
        label: 'Mark up text',
        entries: [pageTool('highlight', 'Highlight'), pageTool('underline', 'Underline'), pageTool('strikeout', 'Strikethrough'), pageTool('squiggly', 'Squiggly underline')]
      },
      {
        id: 'draw',
        label: 'Draw',
        entries: [pageTool('pen', 'Draw'), pageTool('line', 'Line'), pageTool('arrow', 'Arrow'), pageTool('rectangle', 'Rectangle'), pageTool('ellipse', 'Circle'), pageTool('stamp', 'Stamps palette'), cmd('tool.stamp')]
      },
      { id: 'measure', label: 'Measure', entries: [cmd('tool.measure'), cmd('measure.distance'), cmd('measure.perimeter'), cmd('measure.area')] },
      { id: 'review', label: 'Review', entries: [cmd('tool.compare')] }
    ]
  },
  {
    id: 'edit',
    label: 'Edit',
    groups: [
      { id: 'content', label: 'Content', entries: [cmd('tool.edit'), cmd('edit.text'), cmd('edit.addText'), cmd('edit.image')] },
      {
        id: 'page-content',
        label: 'Page content',
        entries: [
          form('header-footer', 'Header and footer'),
          form('watermark', 'Watermark'),
          form('background', 'Background'),
          form('bates', 'Bates numbering'),
          form('link', 'Link'),
          form('button', 'Button'),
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
          cmd('tool.fill-sign'),
          cmd('esign.fill'),
          pageTool('fs-text', 'Type text', 'fillsign'),
          pageTool('fs-check', 'Checkmark', 'fillsign'),
          pageTool('fs-cross', 'Crossmark', 'fillsign'),
          pageTool('fs-dot', 'Dot', 'fillsign'),
          pageTool('fs-rect', 'Rectangle', 'fillsign'),
          pageTool('fs-line', 'Line', 'fillsign'),
          pageTool('fs-date', 'Date', 'fillsign')
        ]
      },
      { id: 'sign', label: 'Sign', entries: [pageTool('fs-signature', 'Sign', 'fillsign'), pageTool('fs-initials', 'Initials', 'fillsign'), cmd('sign.digital'), cmd('sign.validate'), cmd('tool.certificates')] },
      { id: 'prepare', label: 'Prepare', entries: [cmd('tool.prepare-form')] }
    ]
  },
  {
    id: 'pages',
    label: 'Pages',
    groups: [
      { id: 'organize', label: 'Organize', entries: [cmd('tool.organize'), cmd('pages.organize'), cmd('pages.rotateCw'), cmd('pages.rotateCcw'), cmd('pages.delete')] },
      { id: 'insert', label: 'Insert and split', entries: [cmd('pages.insertFromFile'), cmd('pages.insertBlank'), cmd('pages.extract'), cmd('pages.split'), cmd('tool.combine')] }
    ]
  },
  {
    id: 'protect',
    label: 'Protect',
    groups: [
      { id: 'secure', label: 'Secure', entries: [cmd('tool.protect'), cmd('protect.password'), cmd('tool.sanitize'), cmd('protect.sanitize')] },
      { id: 'redact', label: 'Redact', entries: [cmd('tool.redact'), cmd('redact.mark'), cmd('redact.find'), cmd('redact.apply')] },
      { id: 'standards', label: 'Standards', entries: [cmd('tool.standards'), cmd('save.pdfa')] }
    ]
  },
  {
    id: 'convert',
    label: 'Convert',
    groups: [
      { id: 'export', label: 'Export', entries: [cmd('tool.export'), cmd('export.word'), cmd('export.powerpoint'), cmd('export.excel'), cmd('export.images'), cmd('export.text')] },
      { id: 'optimise', label: 'Optimise', entries: [cmd('tool.compress'), cmd('save.reduced'), cmd('tool.scan-ocr')] },
      { id: 'create', label: 'Create', entries: [cmd('tool.create-pdf'), cmd('tool.convert-to-pdf'), cmd('create.fromFile'), cmd('create.blank'), cmd('create.scan')] }
    ]
  }
]

/**
 * Commands that live in the window's fixed chrome rather than in a mode: the title bar and app menu, the
 * right end of the workbench bar, the Navigator, and the status bar.
 */
export const CHROME: Record<'appMenu' | 'workbench' | 'navigator' | 'statusBar', string[]> = {
  appMenu: ['file.open', 'file.close', 'file.properties', 'file.preferences', 'file.quit', 'window.home', 'window.allTools', 'window.nextTab', 'window.previousTab', 'window.newTab', 'window.reopenClosedTab', 'window.commandPalette', 'help.shortcuts', 'help.about'],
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

/** Commands that are reached only through the command palette (none today; a reviewed list so none appears by accident). */
export const PALETTE_ONLY: string[] = []

/** The mode that shows a command or tool, or undefined for chrome-only and palette-only commands. */
export function modeOf(commandId: string): WorkbenchModeId | undefined {
  for (const mode of MODES) {
    for (const group of mode.groups) {
      if (group.entries.some((entry) => entry.kind === 'command' && entry.id === commandId)) return mode.id
    }
  }
  return undefined
}

/** Every registry command id that this file places, in a mode or in the chrome. */
export function placedCommandIds(): Set<string> {
  const ids = new Set<string>([...PALETTE_ONLY, ...Object.values(CHROME).flat()])
  for (const mode of MODES) {
    for (const group of mode.groups) {
      for (const entry of group.entries) if (entry.kind === 'command') ids.add(entry.id)
    }
  }
  return ids
}
