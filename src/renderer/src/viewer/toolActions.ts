import { enterTool, setAreaTool } from '../store/actions'
import { useWorkspace, type ViewState } from '../store/workspace'
import { applyTextMarkup } from './selectionMarkup'
import { isTextMarkupTool, type ToolId, type ToolMode } from './markupTools'

/**
 * Picking a tool from the workbench bar (or the palette). A tool behaves the same wherever it was chosen: the same
 * modes start, a signature tool
 * asks for a signature first if there is none, and a text tool marks up text that is already selected.
 */

/** The modes in which the page tools can be picked (Prepare a form keeps its panel while a tool is picked). */
const PICK_MODES: ToolMode[] = ['view', 'comment', 'fillsign', 'form']

export type ViewToolAction = 'select' | 'pan' | 'zoom' | 'snapshot'

export function isViewToolActive(view: ViewState, action: ViewToolAction): boolean {
  if (action === 'pan') return view.panTool
  if (action === 'zoom' || action === 'snapshot') return view.areaTool === action
  return view.tool === 'select' && !view.panTool && !view.areaTool && PICK_MODES.includes(view.mode)
}

export function isPageToolActive(view: ViewState, tool: ToolId, mode: Exclude<ToolMode, 'view'>): boolean {
  return !view.panTool && !view.areaTool && view.tool === tool && (view.mode === mode || view.mode === 'form')
}

export function pickViewTool(tabId: string, action: ViewToolAction): void {
  const view = useWorkspace.getState().views[tabId]
  if (!view) return
  if (action === 'zoom' || action === 'snapshot') {
    setAreaTool(tabId, action)
    return
  }
  const pan = action === 'pan'
  // Select (V) puts everything away, panel pages included. In Prepare a form, Select is a tool inside the mode, so the mode and its panel stay.
  const putAway = action === 'select' ? { leftPanel: null, openForm: null } : {}
  useWorkspace
    .getState()
    .patchView(tabId, view.mode === 'form' ? { tool: 'select', panTool: pan, areaTool: null } : { mode: 'view', tool: 'select', panTool: pan, areaTool: null, ...putAway })
}

/** Closes the panel the toolbar opened (a form or page of a tool's panel). The mode it belongs to, if any, ends with it. */
export function closePanelPage(tabId: string): void {
  useWorkspace.getState().patchView(tabId, { leftPanel: null, openForm: null })
}

export function pickPageTool(tabId: string, tool: ToolId, mode: Exclude<ToolMode, 'view'>): void {
  // Sign and Initials arm like any other tool, saved or not: with nothing saved the panel offers to add one, and a click on the page asks.
  const view = useWorkspace.getState().views[tabId]
  // Choosing the tool that is already armed puts it away (there is no Done); with text selected it marks that text instead.
  const selecting = !(window.getSelection()?.isCollapsed ?? true)
  if (view && view.tool === tool && !view.panTool && !view.areaTool && view.mode !== 'form' && !(isTextMarkupTool(tool) && selecting)) {
    pickViewTool(tabId, 'select')
    return
  }
  useWorkspace.getState().patchView(tabId, { panTool: false, areaTool: null })
  enterTool(tabId, mode, tool)
  // Choosing a text tool with text already selected marks it straight away.
  if (isTextMarkupTool(tool)) void applyTextMarkup(tabId, tool as 'highlight')
}

/**
 * Single-key tool shortcuts in a document (not while typing): V Select, H Pan, N Note, T Text box. They are listed in
 * the shortcuts overlay of phase R5.
 */
export const TOOL_HOTKEYS: Record<string, { label: string; run(tabId: string): void }> = {
  v: { label: 'Select', run: (tabId) => pickViewTool(tabId, 'select') },
  h: { label: 'Pan', run: (tabId) => pickViewTool(tabId, 'pan') },
  n: { label: 'Add note', run: (tabId) => pickPageTool(tabId, 'note', 'comment') },
  t: { label: 'Add text box', run: (tabId) => pickPageTool(tabId, 'textbox', 'comment') }
}

/** The hotkey of a tool, for its tooltip. */
export const hotkeyOf = (entry: { kind: 'view-tool'; action: ViewToolAction } | { kind: 'page-tool'; tool: ToolId }): string | undefined => {
  const label = entry.kind === 'view-tool' ? (entry.action === 'select' ? 'V' : entry.action === 'pan' ? 'H' : undefined) : entry.tool === 'note' ? 'N' : entry.tool === 'textbox' ? 'T' : undefined
  return label
}
