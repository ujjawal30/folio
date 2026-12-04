import { enterTool, setAreaTool } from '../store/actions'
import { useWorkspace, type ViewState } from '../store/workspace'
import { hasSignature, useSignatures } from './signatures'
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
  useWorkspace
    .getState()
    .patchView(tabId, view.mode === 'form' ? { tool: 'select', panTool: pan, areaTool: null } : { mode: 'view', tool: 'select', panTool: pan, areaTool: null })
}

export function pickPageTool(tabId: string, tool: ToolId, mode: Exclude<ToolMode, 'view'>): void {
  if ((tool === 'fs-signature' || tool === 'fs-initials') && !hasSignature(tool === 'fs-signature' ? 'signature' : 'initials')) {
    useSignatures.getState().openDialog(true, tool === 'fs-signature' ? 'signature' : 'initials')
    return
  }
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
  n: { label: 'Add a comment', run: (tabId) => pickPageTool(tabId, 'note', 'comment') },
  t: { label: 'Add text comment', run: (tabId) => pickPageTool(tabId, 'textbox', 'comment') }
}

/** The hotkey of a tool, for its tooltip. */
export const hotkeyOf = (entry: { kind: 'view-tool'; action: ViewToolAction } | { kind: 'page-tool'; tool: ToolId }): string | undefined => {
  const label = entry.kind === 'view-tool' ? (entry.action === 'select' ? 'V' : entry.action === 'pan' ? 'H' : undefined) : entry.tool === 'note' ? 'N' : entry.tool === 'textbox' ? 'T' : undefined
  return label
}
