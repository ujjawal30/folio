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
 * With the Inspector open and a tool that has properties armed (and nothing selected), the first page is that tool's
 * properties, the same ones the quick strip shows, with all of them labelled.
 *
 * It is shown while a tool panel is open or the Inspector was opened, and is absent otherwise.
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
  const [width, setWidth] = usePanelWidth('folio.inspector-width', 320, MIN_WIDTH, MAX_WIDTH)
  if (!leftPanel && !inspectorOpen) return null

  const close = (): void => patchView(tabId, { inspectorOpen: false })
  return (
    <div className={styles.dock} style={{ width }} data-frame="inspector">
      <PanelResizer side="left" width={width} min={MIN_WIDTH} max={MAX_WIDTH} onChange={setWidth} label="Resize the tool panel" />
      <div className={styles.host}>
        {inspectorOpen && selected ? (
          <AnnotationInspector key={selected.id} tabId={tabId} annotation={selected} onClose={close} />
        ) : inspectorOpen && armed && !leftPanel ? (
          <ToolPropertiesPanel tabId={tabId} tool={armed} onClose={close} />
        ) : leftPanel ? (
          <LeftPanelHost tabId={tabId} />
        ) : (
          <DocumentInspector tabId={tabId} onClose={close} />
        )}
      </div>
    </div>
  )
}
