import { modeOf, MODES, type WorkbenchModeId } from '../commands/modes'
import type { ToolMode } from '../viewer/markupTools'
import { enterMode } from './actions'
import { commitText } from './textedit'
import { useWorkspace } from './workspace'

/**
 * The workbench: which of the seven modes (Read, Annotate, Edit, Forms & Sign, Pages, Protect, Convert)
 * a document's toolbar is showing. The choice is the tab's `workbench` view state. It follows what you do as well as
 * what you click: starting a tool or opening a tool panel (from the app menu, the Find box, a command) moves the
 * toolbar to the mode that tool belongs to, so the controls for what you are doing are always the ones showing.
 */

export const WORKBENCH_ORDER: WorkbenchModeId[] = MODES.map((mode) => mode.id)

/** The workbench mode a tool mode belongs to. */
export const WORKBENCH_OF_MODE: Partial<Record<ToolMode, WorkbenchModeId>> = {
  comment: 'annotate',
  measure: 'annotate',
  edit: 'edit',
  fillsign: 'forms',
  form: 'forms',
  sign: 'forms',
  redact: 'protect'
}

/** The workbench mode that shows a tool panel (a `leftPanel` id: a tool id, or the old tabs' ids). */
export function workbenchOfPanel(panel: string): WorkbenchModeId | undefined {
  const tool = panel === 'convert' ? 'export' : panel === 'esign' ? 'fill-sign' : panel
  return modeOf(`tool.${tool}`)
}

/**
 * Shows another workbench mode. Whatever the old mode had going ends first: text being typed is written, the tool goes
 * back to Select, and the tool panel (and Organize pages) of the old mode closes. Edit starts editing at once, as
 * Acrobat's Edit tab did, so the page's text can be clicked.
 */
export async function setWorkbench(tabId: string, id: WorkbenchModeId): Promise<void> {
  const state = useWorkspace.getState()
  const view = state.views[tabId]
  if (!view || view.workbench === id) return
  if (view.mode === 'edit' && !(await commitText())) return
  // An Inspector opened on a selected item (Properties) goes with the mode change; the Details button's document page is the person's to close.
  useWorkspace.getState().patchView(tabId, {
    workbench: id,
    ...(view.inspectSelection ? { inspectorOpen: false, inspectSelection: false } : {}),
    mode: 'view',
    tool: 'select',
    panTool: false,
    areaTool: null,
    leftPanel: null,
    openForm: null
  })
  if (id === 'edit') enterMode(tabId, 'edit', 'edit-text')
}

/** Shows the nth mode (1 to 7), for the Alt+1 to Alt+7 shortcuts. */
export function setWorkbenchByNumber(tabId: string, number: number): void {
  const id = WORKBENCH_ORDER[number - 1]
  if (id) void setWorkbench(tabId, id)
}
