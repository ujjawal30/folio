import { PdfAnnotationSubtype } from '@embedpdf/models'
import type { RecentFile } from '@shared/ipc'
import { TOOLS } from '@shared/tools'
import { checkForUpdatesNow, useUpdates } from '../store/updates'
import { useMarkup, allAnnotations } from '../store/markup'
import { openCompressDialog } from '../store/compress'
import { createBlankPdf, openCreateDialog } from '../store/convert'
import { redo, requestCloseActiveTab, saveDocument, undo } from '../store/edits'
import { openExportDialog, type ExportKind } from '../store/export'
import { printDocument, setReadMode, toggleFullScreen } from '../store/frame'
import { addPicture } from '../store/imageedit'
import { openPdfaDialog } from '../store/pdfa'
import { toggleReadAloud } from '../store/readAloud'
import { openSettings } from '../store/preferences'
import { openApplyDialog, openFindDialog, openProtectDialog, openSanitizeDialog } from '../store/security'
import { showSignatureDetails, openSignDialog, reviewSignatures } from '../store/signing'
import {
  chooseFileToInsert,
  deletePages,
  insertBlankPages,
  openExtractDialog,
  openSplitDialog,
  rotatePages
} from '../store/pages'
import {
  cycleTab,
  enterMode,
  launchTool,
  openFileDialog,
  openSearch,
  previousView,
  rotateView,
  setAreaTool,
  setPageLayout,
  setZoom,
  setZoomMode,
  showProperties,
  stepMatch,
  zoomBy
} from '../store/actions'
import { openShortcuts, togglePalette } from '../store/palette'
import { newTab, reopenClosedTab } from '../store/tabs'
import { useWorkspace, type RightPanelId, type ViewState } from '../store/workspace'

/**
 * Everything the user can do from a menu, toolbar, panel or shortcut, in one place. The main menu, the
 * context menus, the command bar and the tool panels all read this list and ask a command whether it is
 * available right now (`enabled`) and what it does (`run`).
 */
export interface CommandContext {
  /** The active tab, whether or not it holds a document. */
  tabId: string
  hasDocument: boolean
  view: ViewState | undefined
  canUndo: boolean
  canRedo: boolean
  /** The document has changes that are not saved yet. */
  dirty: boolean
  /** Redaction marks waiting to be applied. */
  marks: number
  recents: RecentFile[]
}

export interface Command {
  id: string
  label: string
  /** Shown beside the label in menus. The shortcut itself is handled by the app's key handler. */
  shortcut?: string
  /** Needs an open document. */
  needsDocument?: boolean
  /** Extra condition on top of `needsDocument`. */
  enabled?(ctx: CommandContext): boolean
  run(ctx: CommandContext): void
}

/** Reads the state a command needs, outside React (key handlers and tests). */
export function readCommandContext(): CommandContext {
  const workspace = useWorkspace.getState()
  const tabId = workspace.activeTabId
  const markup = useMarkup.getState().docs[tabId]
  return {
    tabId,
    hasDocument: !!workspace.documents[tabId],
    view: workspace.views[tabId],
    canUndo: (markup?.undo.length ?? 0) > 0,
    canRedo: (markup?.redo.length ?? 0) > 0,
    dirty: markup?.dirty ?? false,
    marks: allAnnotations(markup).filter((a) => a.type === PdfAnnotationSubtype.REDACT).length,
    recents: workspace.recents
  }
}

/** The same state for a component, which re-renders when any of it changes. */
export function useCommandContext(): CommandContext {
  const tabId = useWorkspace((s) => s.activeTabId)
  const hasDocument = useWorkspace((s) => !!s.documents[s.activeTabId])
  const view = useWorkspace((s) => s.views[s.activeTabId])
  const recents = useWorkspace((s) => s.recents)
  const canUndo = useMarkup((s) => (s.docs[tabId]?.undo.length ?? 0) > 0)
  const canRedo = useMarkup((s) => (s.docs[tabId]?.redo.length ?? 0) > 0)
  const dirty = useMarkup((s) => s.docs[tabId]?.dirty ?? false)
  const marks = useMarkup(
    (s) => allAnnotations(s.docs[tabId]).filter((a) => a.type === PdfAnnotationSubtype.REDACT).length
  )
  return { tabId, hasDocument, view, canUndo, canRedo, dirty, marks, recents }
}

const COMMANDS = new Map<string, Command>()

function def(command: Command): void {
  COMMANDS.set(command.id, command)
}

export const getCommand = (id: string): Command | undefined => COMMANDS.get(id)

/** Every command, in the order they were defined (for the command palette and the parity test). */
export const allCommands = (): Command[] => [...COMMANDS.values()]

export function isEnabled(command: Command, ctx: CommandContext): boolean {
  if (command.needsDocument && !ctx.hasDocument) return false
  return command.enabled ? command.enabled(ctx) : true
}

/** Runs a command if it exists and is available. */
export function runCommand(id: string, ctx: CommandContext = readCommandContext()): void {
  const command = COMMANDS.get(id)
  if (command && isEnabled(command, ctx)) command.run(ctx)
}

/** The pages a page command acts on: those chosen in Organize pages, or else the page being read. */
const targetPages = (ctx: CommandContext): number[] =>
  ctx.view?.organize && ctx.view.pageSelection.length > 0 ? ctx.view.pageSelection : [ctx.view?.currentPage ?? 0]

const togglePanel = (ctx: CommandContext, panel: RightPanelId): void =>
  useWorkspace.getState().patchView(ctx.tabId, { rightPanel: ctx.view?.rightPanel === panel ? null : panel })

// --- File -----------------------------------------------------------------

def({ id: 'file.open', label: 'Open…', shortcut: 'Ctrl+O', run: () => void openFileDialog() })
def({ id: 'file.save', label: 'Save', shortcut: 'Ctrl+S', needsDocument: true, enabled: (c) => c.dirty, run: (c) => void saveDocument(c.tabId) })
def({ id: 'file.saveAs', label: 'Save as…', shortcut: 'Ctrl+Shift+S', needsDocument: true, run: (c) => void saveDocument(c.tabId, true) })
def({ id: 'file.print', label: 'Print…', shortcut: 'Ctrl+P', needsDocument: true, run: (c) => void printDocument(c.tabId) })
def({ id: 'file.close', label: 'Close', shortcut: 'Ctrl+W', run: () => requestCloseActiveTab() })
def({ id: 'file.properties', label: 'Document properties…', shortcut: 'Ctrl+D', needsDocument: true, run: (c) => showProperties(c.tabId) })
def({ id: 'file.preferences', label: 'Settings…', shortcut: 'Ctrl+,', run: () => openSettings() })
def({ id: 'file.quit', label: 'Exit Folio', shortcut: 'Ctrl+Q', run: () => window.api.quit() })

def({ id: 'create.fromFile', label: 'Create PDF from file…', run: () => openCreateDialog() })
def({ id: 'create.blank', label: 'Blank PDF', run: () => void createBlankPdf() })
def({ id: 'create.scan', label: 'Scan to PDF…', run: () => openCreateDialog('scanner') })

def({ id: 'save.reduced', label: 'Reduce file size…', needsDocument: true, run: (c) => openCompressDialog(c.tabId) })
def({ id: 'save.pdfa', label: 'Convert to PDF/A…', needsDocument: true, run: (c) => void openPdfaDialog(c.tabId) })

const exportTo = (id: string, label: string, kind: ExportKind): void =>
  def({ id, label, needsDocument: true, run: (c) => openExportDialog(c.tabId, kind) })
exportTo('export.word', 'Microsoft Word', 'docx')
exportTo('export.powerpoint', 'Microsoft PowerPoint', 'pptx')
exportTo('export.excel', 'Microsoft Excel', 'xlsx')
exportTo('export.images', 'Images (PNG or JPEG)', 'images')
exportTo('export.text', 'Plain text', 'txt')

// --- Edit and search --------------------------------------------------------

def({ id: 'edit.undo', label: 'Undo', shortcut: 'Ctrl+Z', needsDocument: true, enabled: (c) => c.canUndo, run: (c) => void undo(c.tabId) })
def({ id: 'edit.redo', label: 'Redo', shortcut: 'Ctrl+Y', needsDocument: true, enabled: (c) => c.canRedo, run: (c) => void redo(c.tabId) })
def({ id: 'edit.copy', label: 'Copy', shortcut: 'Ctrl+C', needsDocument: true, run: () => void document.execCommand('copy') })
def({ id: 'edit.find', label: 'Find…', shortcut: 'Ctrl+F', needsDocument: true, run: (c) => openSearch(c.tabId) })
def({ id: 'edit.findNext', label: 'Find next', shortcut: 'F3', needsDocument: true, run: (c) => stepMatch(c.tabId, 1) })
def({ id: 'edit.findPrevious', label: 'Find previous', shortcut: 'Shift+F3', needsDocument: true, run: (c) => stepMatch(c.tabId, -1) })
def({ id: 'edit.text', label: 'Edit text', needsDocument: true, run: (c) => enterMode(c.tabId, 'edit', 'edit-text') })
def({ id: 'edit.addText', label: 'Add text', needsDocument: true, run: (c) => enterMode(c.tabId, 'edit', 'edit-add-text') })
def({ id: 'edit.image', label: 'Add image…', needsDocument: true, run: (c) => void addPicture(c.tabId) })

// --- View and window ------------------------------------------------------

def({ id: 'view.zoomIn', label: 'Zoom in', shortcut: 'Ctrl++', needsDocument: true, run: (c) => zoomBy(c.tabId, 1) })
def({ id: 'view.zoomOut', label: 'Zoom out', shortcut: 'Ctrl+-', needsDocument: true, run: (c) => zoomBy(c.tabId, -1) })
def({ id: 'view.actualSize', label: 'Actual size', shortcut: 'Ctrl+1', needsDocument: true, run: (c) => setZoom(c.tabId, 1) })
def({ id: 'view.fitWidth', label: 'Fit width', shortcut: 'Ctrl+2', needsDocument: true, run: (c) => setZoomMode(c.tabId, 'fit-width') })
def({ id: 'view.fitPage', label: 'Fit page', shortcut: 'Ctrl+0', needsDocument: true, run: (c) => setZoomMode(c.tabId, 'fit-page') })
def({ id: 'view.readAloud', label: 'Read aloud', needsDocument: true, run: (c) => void toggleReadAloud(c.tabId) })
def({ id: 'view.readMode', label: 'Read mode', needsDocument: true, run: (c) => setReadMode(c.tabId, !c.view?.readMode) })
def({ id: 'view.fullScreen', label: 'Full screen', shortcut: 'F11', needsDocument: true, run: () => toggleFullScreen() })
def({ id: 'view.rotateView', label: 'Rotate view clockwise', needsDocument: true, run: (c) => rotateView(c.tabId, 1) })
def({ id: 'view.rotateViewBack', label: 'Rotate view counterclockwise', needsDocument: true, run: (c) => rotateView(c.tabId, -1) })
def({ id: 'view.previousView', label: 'Previous view', needsDocument: true, enabled: (c) => (c.view?.back.length ?? 0) > 0, run: (c) => previousView(c.tabId) })
def({ id: 'view.fitHeight', label: 'Fit height', needsDocument: true, run: (c) => setZoomMode(c.tabId, 'fit-height') })
def({ id: 'view.fitContent', label: 'Fit visible content', needsDocument: true, run: (c) => setZoomMode(c.tabId, 'fit-content') })
def({ id: 'view.singlePage', label: 'Single-page view', needsDocument: true, run: (c) => setPageLayout(c.tabId, { pageLayout: 'single' }) })
def({ id: 'view.twoPage', label: 'Two-page view', needsDocument: true, run: (c) => setPageLayout(c.tabId, { pageLayout: 'two' }) })
def({ id: 'view.coverPage', label: 'Show cover page', needsDocument: true, enabled: (c) => c.view?.pageLayout === 'two', run: (c) => setPageLayout(c.tabId, { cover: !c.view?.cover }) })
def({ id: 'view.scrolling', label: 'Continuous scrolling', needsDocument: true, run: (c) => setPageLayout(c.tabId, { scrolling: !c.view?.scrolling }) })
def({ id: 'view.marqueeZoom', label: 'Zoom to area', needsDocument: true, run: (c) => setAreaTool(c.tabId, 'zoom') })
def({ id: 'view.snapshot', label: 'Snapshot', needsDocument: true, run: (c) => setAreaTool(c.tabId, 'snapshot') })
def({ id: 'view.pages', label: 'Pages', needsDocument: true, run: (c) => togglePanel(c, 'pages') })
def({ id: 'view.comments', label: 'Comments', needsDocument: true, run: (c) => togglePanel(c, 'comments') })
def({ id: 'view.bookmarks', label: 'Bookmarks', needsDocument: true, run: (c) => togglePanel(c, 'bookmarks') })

def({ id: 'window.home', label: 'Home', run: () => useWorkspace.getState().setActiveTab('home') })
def({ id: 'window.allTools', label: 'All tools', run: () => useWorkspace.getState().showHome('tools') })
def({ id: 'window.nextTab', label: 'Next tab', shortcut: 'Ctrl+Tab', run: () => cycleTab(1) })
def({ id: 'window.previousTab', label: 'Previous tab', shortcut: 'Ctrl+Shift+Tab', run: () => cycleTab(-1) })
def({ id: 'window.commandPalette', label: 'Command palette', shortcut: 'Ctrl+K', run: () => togglePalette() })
def({ id: 'window.newTab', label: 'New tab', shortcut: 'Ctrl+T', run: () => newTab() })
def({ id: 'window.reopenClosedTab', label: 'Reopen closed tab', shortcut: 'Ctrl+Shift+T', enabled: () => useWorkspace.getState().closedTabs.length > 0, run: () => void reopenClosedTab() })
def({ id: 'help.shortcuts', label: 'Keyboard shortcuts', shortcut: 'Ctrl+/', run: () => openShortcuts() })
def({
  id: 'help.about',
  label: 'About Folio',
  run: () => useWorkspace.getState().notify('info', `Folio ${window.api.appVersion}. View, edit and sign PDFs on Windows.`)
})
def({
  id: 'help.checkForUpdates',
  label: 'Check for updates',
  // A dev run or test run has nothing to update.
  enabled: () => useUpdates.getState().status?.phase !== 'unavailable',
  run: () => {
    // The result (checking, up to date, downloading, failed) shows on the About page.
    openSettings('about')
    void checkForUpdatesNow()
  }
})

// --- Pages --------------------------------------------------------------------

def({
  id: 'pages.organize',
  label: 'Organize pages',
  needsDocument: true,
  run: (c) => useWorkspace.getState().patchView(c.tabId, { organize: true, pageSelection: [c.view?.currentPage ?? 0] })
})
def({ id: 'pages.rotateCw', label: 'Rotate pages clockwise', needsDocument: true, run: (c) => void rotatePages(c.tabId, targetPages(c), 1) })
def({ id: 'pages.rotateCcw', label: 'Rotate pages counterclockwise', needsDocument: true, run: (c) => void rotatePages(c.tabId, targetPages(c), 3) })
def({ id: 'pages.delete', label: 'Delete pages', needsDocument: true, run: (c) => void deletePages(c.tabId, targetPages(c)) })
def({ id: 'pages.insertFromFile', label: 'Insert pages from file…', needsDocument: true, run: (c) => void chooseFileToInsert(c.tabId) })
def({
  id: 'pages.replace',
  label: 'Replace pages from file…',
  needsDocument: true,
  // Replacing works on pages chosen in Organize pages.
  enabled: (c) => !!c.view?.organize && c.view.pageSelection.length > 0,
  run: (c) => void chooseFileToInsert(c.tabId, targetPages(c))
})
def({ id: 'pages.insertBlank', label: 'Insert blank page', needsDocument: true, run: (c) => void insertBlankPages(c.tabId, Math.max(...targetPages(c))) })
def({
  id: 'pages.extract',
  label: 'Extract pages…',
  needsDocument: true,
  run: (c) => {
    // Extract works on the chosen pages, so remember the page being read as the choice.
    if (!(c.view?.organize && c.view.pageSelection.length > 0)) useWorkspace.getState().patchView(c.tabId, { pageSelection: targetPages(c) })
    openExtractDialog(c.tabId)
  }
})
def({ id: 'pages.split', label: 'Split document…', needsDocument: true, run: (c) => openSplitDialog(c.tabId) })

// --- Protect, redact, sign -----------------------------------------------------

def({ id: 'protect.password', label: 'Protect with password…', needsDocument: true, run: (c) => openProtectDialog(c.tabId) })
def({ id: 'protect.sanitize', label: 'Remove hidden information…', needsDocument: true, run: (c) => openSanitizeDialog(c.tabId) })
def({ id: 'redact.mark', label: 'Redact text and images', needsDocument: true, run: (c) => enterMode(c.tabId, 'redact', 'redact-text') })
def({
  id: 'redact.find',
  label: 'Find text and redact…',
  needsDocument: true,
  run: (c) => {
    enterMode(c.tabId, 'redact')
    openFindDialog(c.tabId)
  }
})
def({ id: 'redact.apply', label: 'Apply redactions…', needsDocument: true, enabled: (c) => c.marks > 0, run: (c) => openApplyDialog(c.tabId) })
def({ id: 'sign.digital', label: 'Sign with digital ID…', needsDocument: true, run: (c) => openSignDialog(c.tabId) })
def({ id: 'sign.validate', label: 'Check signatures', needsDocument: true, run: (c) => reviewSignatures(c.tabId) })
def({ id: 'esign.fill', label: 'Fill and sign', needsDocument: true, run: (c) => enterMode(c.tabId, 'fillsign', 'fs-text') })

// --- Measure --------------------------------------------------------------------

def({ id: 'measure.distance', label: 'Measure distance', needsDocument: true, run: (c) => enterMode(c.tabId, 'measure', 'measure-distance') })
def({ id: 'measure.perimeter', label: 'Measure perimeter', needsDocument: true, run: (c) => enterMode(c.tabId, 'measure', 'measure-perimeter') })
def({ id: 'measure.area', label: 'Measure area', needsDocument: true, run: (c) => enterMode(c.tabId, 'measure', 'measure-area') })

// --- Tools: one command per tool in the registry ---------------------------------

for (const tool of TOOLS) {
  def({ id: `tool.${tool.id}`, label: tool.title, run: () => launchTool(tool.id) })
}
