import { useEffect, useState } from 'react'
import { makeStyles, mergeClasses, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger, tokens, Tooltip } from '@fluentui/react-components'
import {
  Bookmark20Regular,
  Checkmark20Regular,
  ChevronDown20Regular,
  ChevronUp20Regular,
  CommentMultiple20Regular,
  DocumentEdit20Regular,
  DocumentMultiple20Regular,
  ArrowRotateClockwise20Regular,
  ZoomFit20Regular,
  ZoomIn20Regular,
  ZoomOut20Regular
} from '@fluentui/react-icons'
import { runCommand } from '../commands/registry'
import { rotateView, setPageLayout, setZoom, setZoomMode, zoomBy } from '../store/actions'
import { useWindowState } from '../store/frame'
import { useWorkspace, type RightPanelId } from '../store/workspace'
import { layout, surfaces } from '../theme/surfaces'

const useStyles = makeStyles({
  rail: {
    width: `${layout.railWidth}px`,
    flexShrink: 0,
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '2px',
    padding: `${tokens.spacingVerticalS} 0`,
    backgroundColor: surfaces.panel,
    borderLeft: `1px solid ${surfaces.stroke}`
  },
  button: {
    width: '36px',
    height: '36px',
    padding: 0,
    display: 'grid',
    placeItems: 'center',
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':disabled': { color: tokens.colorNeutralForegroundDisabled, cursor: 'default', backgroundColor: 'transparent' },
    '& svg': { width: '22px', height: '22px' }
  },
  active: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1 },
  spacer: { flex: 1 },
  pageBox: {
    width: '34px',
    height: '34px',
    boxSizing: 'border-box',
    textAlign: 'center',
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    ':focus': { outline: `1px solid ${tokens.colorBrandStroke1}` }
  },
  pageTotal: {
    width: '34px',
    height: '26px',
    display: 'grid',
    placeItems: 'center',
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300
  },
  rule: { width: '28px', height: '1px', margin: `${tokens.spacingVerticalXS} 0`, backgroundColor: surfaces.stroke }
})

const PANELS: { id: RightPanelId; label: string; icon: React.ReactElement }[] = [
  { id: 'comments', label: 'Comments', icon: <CommentMultiple20Regular /> },
  { id: 'bookmarks', label: 'Bookmarks', icon: <Bookmark20Regular /> },
  { id: 'pages', label: 'Pages', icon: <DocumentMultiple20Regular /> },
  // Only while a form is being prepared.
  { id: 'fields', label: 'Fields', icon: <DocumentEdit20Regular /> }
]

/** The strip at the right edge of a document: panel toggles, then the page navigator, page display and zoom. */
export function RightRail({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const pageCount = useWorkspace((s) => s.documents[tabId]?.pageCount ?? 0)
  const patchView = useWorkspace((s) => s.patchView)
  const scrollToPage = useWorkspace((s) => s.scrollToPage)
  const fullScreen = useWindowState((s) => s.fullScreen)
  const [pageText, setPageText] = useState('1')

  const currentPage = view?.currentPage ?? 0
  useEffect(() => setPageText(String(currentPage + 1)), [currentPage])
  if (!view) return null

  const goToTypedPage = (): void => {
    const page = Number.parseInt(pageText, 10)
    if (Number.isFinite(page)) scrollToPage(tabId, Math.min(Math.max(page, 1), pageCount) - 1)
    else setPageText(String(currentPage + 1))
  }

  const actualSize = view.zoomMode === 'custom' && Math.abs(view.zoom - 1) < 0.001
  const percent = `${Math.round(view.effectiveZoom * 100)}%`

  return (
    <div className={styles.rail} role="toolbar" aria-orientation="vertical" aria-label="Panels and page navigation">
      {PANELS.filter((panel) => panel.id !== 'fields' || view.mode === 'form').map((panel) => (
        <Tooltip key={panel.id} content={panel.label} relationship="label" positioning="before">
          <button
            type="button"
            className={mergeClasses(styles.button, view.rightPanel === panel.id && styles.active)}
            aria-pressed={view.rightPanel === panel.id}
            aria-label={panel.label}
            onClick={() => patchView(tabId, { rightPanel: view.rightPanel === panel.id ? null : panel.id })}
          >
            {panel.icon}
          </button>
        </Tooltip>
      ))}

      <div className={styles.spacer} />

      <input
        className={styles.pageBox}
        value={pageText}
        aria-label="Page number"
        title={`Page ${currentPage + 1} of ${pageCount}`}
        onChange={(event) => setPageText(event.target.value.replace(/\D/g, ''))}
        onFocus={(event) => event.target.select()}
        onBlur={goToTypedPage}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            goToTypedPage()
            event.currentTarget.blur()
          }
        }}
      />
      <span className={styles.pageTotal} aria-label={`${pageCount} pages in total`} title={`${pageCount} pages in total`}>
        {pageCount}
      </span>
      <Tooltip content="Previous page" relationship="label" positioning="before">
        <button type="button" className={styles.button} disabled={currentPage <= 0} aria-label="Previous page" onClick={() => scrollToPage(tabId, currentPage - 1)}>
          <ChevronUp20Regular />
        </button>
      </Tooltip>
      <Tooltip content="Next page" relationship="label" positioning="before">
        <button type="button" className={styles.button} disabled={currentPage >= pageCount - 1} aria-label="Next page" onClick={() => scrollToPage(tabId, currentPage + 1)}>
          <ChevronDown20Regular />
        </button>
      </Tooltip>
      <div className={styles.rule} />

      <Tooltip content="Rotate view clockwise (the file is not changed)" relationship="label" positioning="before">
        <button type="button" className={styles.button} aria-label="Rotate view" onClick={() => rotateView(tabId, 1)}>
          <ArrowRotateClockwise20Regular />
        </button>
      </Tooltip>
      <Menu positioning={{ position: 'before', align: 'end' }}>
        <MenuTrigger disableButtonEnhancement>
          <Tooltip content="Page display" relationship="label" positioning="before">
            <button type="button" className={styles.button} aria-label="Page display">
              <ZoomFit20Regular />
            </button>
          </Tooltip>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem secondaryContent={view.pageLayout === 'single' ? <Checkmark20Regular /> : undefined} onClick={() => setPageLayout(tabId, { pageLayout: 'single' })}>
              Single-page view
            </MenuItem>
            <MenuItem secondaryContent={view.pageLayout === 'two' ? <Checkmark20Regular /> : undefined} onClick={() => setPageLayout(tabId, { pageLayout: 'two' })}>
              Two-page view
            </MenuItem>
            <MenuItem
              disabled={view.pageLayout !== 'two'}
              secondaryContent={view.pageLayout === 'two' && view.cover ? <Checkmark20Regular /> : undefined}
              onClick={() => setPageLayout(tabId, { cover: !view.cover })}
            >
              Show cover page
            </MenuItem>
            <MenuDivider />
            <MenuItem secondaryContent={view.scrolling ? <Checkmark20Regular /> : undefined} onClick={() => setPageLayout(tabId, { scrolling: !view.scrolling })}>
              Enable scrolling
            </MenuItem>
            <MenuDivider />
            <MenuItem secondaryContent={actualSize ? <Checkmark20Regular /> : undefined} onClick={() => setZoom(tabId, 1)}>
              Actual size
            </MenuItem>
            <MenuItem secondaryContent={view.zoomMode === 'fit-page' ? <Checkmark20Regular /> : undefined} onClick={() => setZoomMode(tabId, 'fit-page')}>
              Zoom to page level
            </MenuItem>
            <MenuItem secondaryContent={view.zoomMode === 'fit-width' ? <Checkmark20Regular /> : undefined} onClick={() => setZoomMode(tabId, 'fit-width')}>
              Fit to width
            </MenuItem>
            <MenuItem secondaryContent={view.zoomMode === 'fit-height' ? <Checkmark20Regular /> : undefined} onClick={() => setZoomMode(tabId, 'fit-height')}>
              Fit height
            </MenuItem>
            <MenuItem secondaryContent={view.zoomMode === 'fit-content' ? <Checkmark20Regular /> : undefined} onClick={() => setZoomMode(tabId, 'fit-content')}>
              Fit visible content
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={() => runCommand('view.readMode')}>Read mode</MenuItem>
            <MenuItem secondaryContent={fullScreen ? <Checkmark20Regular /> : undefined} onClick={() => runCommand('view.fullScreen')}>
              Full screen mode
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      <Tooltip content={`Zoom in (${percent})`} relationship="label" positioning="before">
        <button type="button" className={styles.button} aria-label="Zoom in" onClick={() => zoomBy(tabId, 1)}>
          <ZoomIn20Regular />
        </button>
      </Tooltip>
      <Tooltip content={`Zoom out (${percent})`} relationship="label" positioning="before">
        <button type="button" className={styles.button} aria-label="Zoom out" onClick={() => zoomBy(tabId, -1)}>
          <ZoomOut20Regular />
        </button>
      </Tooltip>
    </div>
  )
}
