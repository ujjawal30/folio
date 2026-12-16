import { useEffect } from 'react'
import { makeStyles } from '@fluentui/react-components'
import { allAnnotations, useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { LeftPanelHost } from './panels/PanelHosts'
import { AnnotationInspector } from './AnnotationInspector'
import { DocumentInspector } from './DocumentInspector'
import { PanelResizer, usePanelWidth } from './panelSize'
import { hasProperties, ToolPropertiesPanel } from './ToolProperties'

const MIN_WIDTH = 280
const MAX_WIDTH = 520

const useStyles = makeStyles({
  dock: { position: 'relative', display: 'flex', flexDirection: 'column', flexShrink: 0, minHeight: 0, backgroundColor: surfaces.inspector, borderLeft: `1px solid ${surfaces.stroke}` },
  // The tool panels were built for the left and carry their own width and right edge; here they fill the dock.
  host: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, '& > aside, & > section': { flex: 1, width: '100%', minHeight: 0, borderRightStyle: 'none' } }
})

/**
 * The right-hand dock of a document, resizable. It shows one of three things, in this order:
 *
 * 1. the selected annotation's properties, when the Inspector was opened on purpose (the Details button on the toolbar, or
 *    Properties on the floating selection bar). Selecting something never opens it by itself, so the pages do not jump
 *    sideways at every click;
 * 2. the open tool panel (Edit, Convert, E-Sign, Organize pages, the option forms, the options of a mode), which opens it;
 * 3. the document: its file, properties, protection, signatures and actions.
 *
 *
 * While a tool that has properties is armed (and no tool panel is open) the dock is open on that tool's properties. It is
 * derived from the armed tool, never remembered, so it leaves with the tool; closing it puts the tool away (Select, same mode).
 *
 * It is shown while a tool panel is open, a tool with properties is armed, or the Inspector was opened, and is absent otherwise.
 */
export function Inspector({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const leftPanel = useWorkspace((s) => s.views[tabId]?.leftPanel ?? null)
  const inspectorOpen = useWorkspace((s) => s.views[tabId]?.inspectorOpen ?? false)
  const armed = useWorkspace((s) => {
    const v = s.views[tabId]
    return v && v.tool !== 'select' && !v.panTool && !v.areaTool && hasProperties(v.tool) ? v.tool : null
  })
  const patchView = useWorkspace((s) => s.patchView)
  const selected = useMarkup((s) => {
    const doc = s.docs[tabId]
    return doc?.selectedId ? allAnnotations(doc).find((annotation) => annotation.id === doc.selectedId) : undefined
  })
  const inspectSelection = useWorkspace((s) => s.views[tabId]?.inspectSelection ?? false)
  const [width, setWidth] = usePanelWidth('folio.inspector-width', 320, MIN_WIDTH, MAX_WIDTH)
  // An Inspector that opened by itself on what was just placed has no other job: it goes when the item is let go, or when a tool or panel takes over.
  const handedOver = inspectSelection && (!selected || !!leftPanel || !!armed)
  useEffect(() => {
    if (handedOver) patchView(tabId, { inspectorOpen: false, inspectSelection: false })
  }, [handedOver, patchView, tabId])
  if (handedOver) return null
  // The dock follows the armed tool: while a tool with properties is armed the dock is open on it, and it goes when the tool does.
  // Nothing is remembered, so no stale page is left behind when the tool changes.
  if (!leftPanel && !inspectorOpen && !armed) return null

  const close = (): void => patchView(tabId, { inspectorOpen: false, inspectSelection: false })
  // Closing the page of an armed tool puts the tool away (back to Select, in the same workbench mode).
  const closeTool = (): void => patchView(tabId, { inspectorOpen: false, mode: 'view', tool: 'select', panTool: false, areaTool: null })
  return (
    <div className={styles.dock} style={{ width }} data-frame="inspector">
      <PanelResizer side="left" width={width} min={MIN_WIDTH} max={MAX_WIDTH} onChange={setWidth} label="Resize side panel" />
      <div className={styles.host}>
        {inspectorOpen && selected ? (
          <AnnotationInspector key={selected.id} tabId={tabId} annotation={selected} onClose={close} />
        ) : leftPanel ? (
          <LeftPanelHost tabId={tabId} />
        ) : armed ? (
          <ToolPropertiesPanel tabId={tabId} tool={armed} onClose={closeTool} />
        ) : (
          <DocumentInspector tabId={tabId} onClose={close} />
        )}
      </div>
    </div>
  )
}
