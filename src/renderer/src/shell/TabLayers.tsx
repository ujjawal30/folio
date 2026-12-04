import { makeStyles } from '@fluentui/react-components'
import { HomePage } from '../home/HomePage'
import { Later, lazyNamed } from './lazy'
import { useWorkspace } from '../store/workspace'

const SettingsPage = lazyNamed(() => import('../settings/SettingsPage'), 'SettingsPage')
const ToolPageHost = lazyNamed(() => import('../tools/ToolPageHost'), 'ToolPageHost')
const DocumentView = lazyNamed(() => import('../viewer/DocumentView'), 'DocumentView')

const useStyles = makeStyles({
  content: { position: 'relative', flex: 1, minHeight: 0 },
  layer: { position: 'absolute', inset: 0 },
  hidden: { visibility: 'hidden', pointerEvents: 'none' }
})

/**
 * One layer per tab, filling the window under the title bar. Every tab stays mounted, hidden when it is not the
 * active one, so scroll position and zoom survive switching tabs. Both window shells render this.
 */
export function TabLayers(): React.JSX.Element {
  const styles = useStyles()
  const tabs = useWorkspace((s) => s.tabs)
  const activeTabId = useWorkspace((s) => s.activeTabId)

  return (
    <main className={styles.content}>
      {tabs.map((tab) => (
        <div key={tab.id} data-frame-layer={tab.id} className={`${styles.layer} ${tab.id === activeTabId ? '' : styles.hidden}`} aria-hidden={tab.id !== activeTabId}>
          {tab.kind === 'home' ? (
            <HomePage />
          ) : (
            <Later>{tab.kind === 'toolpage' ? <ToolPageHost tabId={tab.id} /> : tab.kind === 'settings' ? <SettingsPage tabId={tab.id} /> : <DocumentView tabId={tab.id} />}</Later>
          )}
        </div>
      ))}
    </main>
  )
}
