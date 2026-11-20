import { makeStyles } from '@fluentui/react-components'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { DocumentBanners } from './DocumentBanners'
import { Inspector } from './Inspector'
import { Navigator } from './Navigator'
import { StatusBar } from './StatusBar'
import { ToolOptionsBar } from './ToolOptionsBar'
import { WorkbenchBar } from './WorkbenchBar'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, backgroundColor: surfaces.reading },
  body: { display: 'flex', flex: 1, minHeight: 0 }
})

/**
 * The frame around a document's pages: the workbench bar (modes and their tools) and the tool options row,
 * banners, the Navigator on the left, the pages (`canvas`, which `DocumentView` still draws and owns), the dock on the
 * right and the status bar. Read mode hides everything but the pages. Phase R4 fills the dock.
 */
export function DocumentFrame({ tabId, canvas }: { tabId: string; canvas: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  const readMode = useWorkspace((s) => s.views[tabId]?.readMode ?? false)
  return (
    <div className={styles.root} data-frame="document">
      {!readMode && <WorkbenchBar tabId={tabId} />}
      {!readMode && <ToolOptionsBar tabId={tabId} />}
      {!readMode && <DocumentBanners tabId={tabId} />}
      <div className={styles.body}>
        {!readMode && <Navigator tabId={tabId} />}
        {canvas}
        {!readMode && <Inspector tabId={tabId} />}
      </div>
      {!readMode && <StatusBar tabId={tabId} />}
    </div>
  )
}
