import { makeStyles, mergeClasses, tokens, Tooltip } from '@fluentui/react-components'
import {
  Bookmark20Regular,
  CommentMultiple20Regular,
  DocumentEdit20Regular,
  DocumentMultiple20Regular,
  Search20Regular,
  ShieldCheckmark20Regular
} from '@fluentui/react-icons'
import { useSignatures } from '../store/signing'
import { useWorkspace, type RightPanelId } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'
import { RightPanelHost } from './panels/PanelHosts'
import { SearchResultsPanel, SignaturesPanel } from './NavigatorPanels'
import { PanelResizer, usePanelWidth } from './panelSize'

const RAIL_WIDTH = 44
const MIN_WIDTH = 240
const MAX_WIDTH = 480

const useStyles = makeStyles({
  root: { display: 'flex', flexShrink: 0, minHeight: 0, backgroundColor: surfaces.sidebar, borderRight: `1px solid ${surfaces.stroke}` },
  rail: {
    width: `${RAIL_WIDTH}px`,
    flexShrink: 0,
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '2px',
    padding: `${tokens.spacingVerticalS} 0`
  },
  button: {
    position: 'relative',
    width: '36px',
    height: '36px',
    padding: 0,
    display: 'grid',
    placeItems: 'center',
    border: 'none',
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover, color: tokens.colorNeutralForeground1 }
  },
  active: {
    backgroundColor: surfaces.selected,
    color: tokens.colorBrandForeground1,
    '::before': { content: '""', position: 'absolute', left: '-4px', top: '10px', width: '3px', height: '16px', borderRadius: '2px', backgroundColor: tokens.colorBrandBackground }
  },
  panel: { position: 'relative', display: 'flex', flexDirection: 'column', minHeight: 0, borderLeft: `1px solid ${surfaces.stroke}` },
  // The existing Comments, Bookmarks, Pages and Fields panels fill the Navigator's width instead of their own.
  host: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, '& > aside': { flex: 1, width: '100%', borderLeftStyle: 'none' } }
})

interface Entry {
  id: RightPanelId
  label: string
  icon: React.ReactElement
}

const ENTRIES: Entry[] = [
  { id: 'pages', label: 'Pages', icon: <DocumentMultiple20Regular /> },
  { id: 'bookmarks', label: 'Bookmarks', icon: <Bookmark20Regular /> },
  { id: 'comments', label: 'Comments', icon: <CommentMultiple20Regular /> },
  // Only while a form is being prepared.
  { id: 'fields', label: 'Fields', icon: <DocumentEdit20Regular /> },
  { id: 'search', label: 'Search results', icon: <Search20Regular /> },
  // Only for a document that carries digital signatures.
  { id: 'signatures', label: 'Signatures', icon: <ShieldCheckmark20Regular /> }
]

/**
 * The left side of a document: a narrow rail of tabs (Pages, Bookmarks, Comments, Fields while preparing a
 * form, Search results, Signatures when the file is signed) and the panel of the chosen tab beside it. The chosen tab
 * is the tab's `rightPanel` view state, so the View commands and form mode that already set it keep working; no tab
 * chosen means the panel is folded away and only the rail shows. The panel can be dragged wider or narrower.
 */
export function Navigator({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)
  const signed = useSignatures((s) => (s.reports[tabId]?.length ?? 0) > 0)
  const [width, setWidth] = usePanelWidth('folio.navigator-width', 300, MIN_WIDTH, MAX_WIDTH)
  if (!view) return null

  const entries = ENTRIES.filter((entry) => (entry.id === 'fields' ? view.mode === 'form' : entry.id === 'signatures' ? signed : true))
  const open = view.rightPanel && entries.some((entry) => entry.id === view.rightPanel) ? view.rightPanel : null
  const close = (): void => patchView(tabId, { rightPanel: null })

  return (
    <div className={styles.root} data-frame="navigator">
      <div className={styles.rail} role="toolbar" aria-orientation="vertical" aria-label="Navigator">
        {entries.map((entry) => (
          <Tooltip key={entry.id} content={entry.label} relationship="label" positioning="after">
            <button
              type="button"
              className={mergeClasses(styles.button, open === entry.id && styles.active)}
              aria-pressed={open === entry.id}
              aria-label={entry.label}
              onClick={() => patchView(tabId, { rightPanel: open === entry.id ? null : entry.id })}
            >
              {entry.icon}
            </button>
          </Tooltip>
        ))}
      </div>
      {open && (
        <div className={styles.panel} style={{ width }} data-frame="navigator-panel">
          <div className={styles.host}>
            {open === 'search' ? (
              <SearchResultsPanel tabId={tabId} onClose={close} />
            ) : open === 'signatures' ? (
              <SignaturesPanel tabId={tabId} onClose={close} />
            ) : (
              <RightPanelHost tabId={tabId} />
            )}
          </div>
          <PanelResizer side="right" width={width} min={MIN_WIDTH} max={MAX_WIDTH} onChange={setWidth} label="Resize the Navigator" />
        </div>
      )}
    </div>
  )
}
