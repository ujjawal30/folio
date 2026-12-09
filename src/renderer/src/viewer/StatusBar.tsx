import { useEffect, useState } from 'react'
import {
  Button,
  makeStyles,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Slider,
  Text,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import {
  ArrowUndo16Regular,
  Checkmark16Regular,
  ChevronDown16Regular,
  ChevronLeft16Regular,
  ChevronRight16Regular,
  Edit16Regular,
  LockClosed16Filled,
  ShieldCheckmark16Regular,
  ShieldError16Regular,
  ShieldQuestion16Regular,
  ZoomIn16Regular,
  ZoomOut16Regular
} from '@fluentui/react-icons'
import { runCommand } from '../commands/registry'
import { rotateView, setPageLayout, setZoom, setZoomMode, showProperties, zoomBy } from '../store/actions'
import { useMarkup } from '../store/markup'
import { formatPageSize, useSettings } from '../store/preferences'
import { useWindowState } from '../store/frame'
import { showSignatureDetails, useSignatures } from '../store/signing'
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEPS, useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'
import { describeSignatures } from './signatureSummary'
import { shown } from './layout'

const STATUS_HEIGHT = 28

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    height: `${STATUS_HEIGHT}px`,
    flexShrink: 0,
    boxSizing: 'border-box',
    padding: `0 ${tokens.spacingHorizontalM}`,
    backgroundColor: surfaces.statusBar,
    borderTop: `1px solid ${surfaces.stroke}`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
    userSelect: 'none'
  },
  group: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, minWidth: 0 },
  spacer: { flex: 1 },
  pageBox: {
    width: '40px',
    height: '20px',
    boxSizing: 'border-box',
    textAlign: 'center',
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: radius.control,
    ':focus': { outline: `1px solid ${tokens.colorBrandStroke1}` }
  },
  small: { minWidth: '24px', height: '22px', padding: '0 4px', fontSize: tokens.fontSizeBase200 },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    height: '20px',
    padding: '0 8px',
    border: 'none',
    borderRadius: radius.pill,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase200,
    cursor: 'pointer',
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground2,
    ':hover': { backgroundColor: surfaces.hover }
  },
  ok: { color: tokens.colorStatusSuccessForeground1 },
  warn: { color: tokens.colorStatusWarningForeground1 },
  bad: { color: tokens.colorStatusDangerForeground1 },
  slider: { width: '120px', minWidth: '80px' },
  percent: { minWidth: '56px', justifyContent: 'flex-end' }
})

// The slider is logarithmic between the smallest and largest zoom, so each notch is the same proportion.
const toSlider = (zoom: number): number => (100 * Math.log(zoom / MIN_ZOOM)) / Math.log(MAX_ZOOM / MIN_ZOOM)
const fromSlider = (value: number): number => MIN_ZOOM * Math.pow(MAX_ZOOM / MIN_ZOOM, value / 100)

const LAYOUT_NAMES = { single: 'Single page', two: 'Two pages' } as const

/**
 * The bar at the foot of a document: where you are (page box), what the page is (size, protection,
 * signatures), how you are viewing it (layout, zoom) and a way back (previous view). Every command behind it
 * is also in the menus and the palette.
 */
export function StatusBar({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const info = useWorkspace((s) => s.documents[tabId])
  const scrollToPage = useWorkspace((s) => s.scrollToPage)
  const units = useSettings((s) => s.settings.units)
  const showSize = useSettings((s) => s.settings.showSizeBadge)
  const reports = useSignatures((s) => s.reports[tabId])
  const dirty = useMarkup((s) => s.docs[tabId]?.dirty ?? false)
  const fullScreen = useWindowState((s) => s.fullScreen)
  const [pageText, setPageText] = useState('1')

  const currentPage = view?.currentPage ?? 0
  useEffect(() => setPageText(String(currentPage + 1)), [currentPage])
  if (!view || !info) return null

  const pageCount = info.pageCount
  const goToTypedPage = (): void => {
    const page = Number.parseInt(pageText, 10)
    if (Number.isFinite(page)) scrollToPage(tabId, Math.min(Math.max(page, 1), pageCount) - 1)
    else setPageText(String(currentPage + 1))
  }

  const page = info.pages[currentPage]
  const size = page ? shown(page, view.viewRotation) : undefined
  const zoom = view.effectiveZoom
  const percent = `${Math.round(zoom * 100)}%`
  const actualSize = view.zoomMode === 'custom' && Math.abs(view.zoom - 1) < 0.001
  const signatures = reports && reports.length > 0 ? describeSignatures(reports) : undefined
  const SignatureIcon = signatures?.kind === 'bad' ? ShieldError16Regular : signatures?.kind === 'ok' ? ShieldCheckmark16Regular : ShieldQuestion16Regular
  const check = (on: boolean): React.ReactElement | undefined => (on ? <Checkmark16Regular /> : undefined)

  return (
    <div className={styles.bar} role="toolbar" aria-label="Document status" data-frame="status-bar">
      <div className={styles.group}>
        <Tooltip content="Previous page" relationship="label">
          <Button className={styles.small} size="small" appearance="subtle" icon={<ChevronLeft16Regular />} aria-label="Previous page" disabled={currentPage <= 0} onClick={() => scrollToPage(tabId, currentPage - 1)} />
        </Tooltip>
        <span>Page</span>
        <input
          className={styles.pageBox}
          value={pageText}
          aria-label="Page number"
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
        <span aria-label={`${pageCount} ${pageCount === 1 ? 'page' : 'pages'} in total`}>of {pageCount}</span>
        <Tooltip content="Next page" relationship="label">
          <Button className={styles.small} size="small" appearance="subtle" icon={<ChevronRight16Regular />} aria-label="Next page" disabled={currentPage >= pageCount - 1} onClick={() => scrollToPage(tabId, currentPage + 1)} />
        </Tooltip>
        {view.back.length > 0 && (
          <Tooltip content="Back to previous view" relationship="label">
            <Button className={styles.small} size="small" appearance="subtle" icon={<ArrowUndo16Regular />} aria-label="Back to previous view" onClick={() => runCommand('view.previousView')} />
          </Tooltip>
        )}
      </div>

      {showSize && size && <Text size={200}>{formatPageSize(size.width, size.height, units)}</Text>}

      {dirty && (
        <span className={styles.chip} title="This document has unsaved changes">
          <Edit16Regular /> Unsaved
        </span>
      )}
      {info.security.encrypted && (
        <button type="button" className={styles.chip} title="This document is protected. Select to view its properties." onClick={() => showProperties(tabId)}>
          <LockClosed16Filled /> Protected
        </button>
      )}
      {signatures && (
        <button
          type="button"
          className={`${styles.chip} ${signatures.kind === 'ok' ? styles.ok : signatures.kind === 'bad' ? styles.bad : styles.warn}`}
          title={signatures.summary}
          onClick={() => showSignatureDetails(tabId)}
        >
          <SignatureIcon /> {signatures.kind === 'bad' ? 'Signature invalid' : signatures.kind === 'ok' ? 'Signed' : 'Signed, not verified'}
        </button>
      )}

      <div className={styles.spacer} />

      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Button className={styles.small} size="small" appearance="subtle" iconPosition="after" icon={<ChevronDown16Regular />} aria-label="Page layout">
            {LAYOUT_NAMES[view.pageLayout]}
          </Button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem secondaryContent={check(view.pageLayout === 'single')} onClick={() => setPageLayout(tabId, { pageLayout: 'single' })}>
              Single page
            </MenuItem>
            <MenuItem secondaryContent={check(view.pageLayout === 'two')} onClick={() => setPageLayout(tabId, { pageLayout: 'two' })}>
              Two pages
            </MenuItem>
            <MenuItem disabled={view.pageLayout !== 'two'} secondaryContent={check(view.pageLayout === 'two' && view.cover)} onClick={() => setPageLayout(tabId, { cover: !view.cover })}>
              Show cover page
            </MenuItem>
            <MenuItem secondaryContent={check(view.scrolling)} onClick={() => setPageLayout(tabId, { scrolling: !view.scrolling })}>
              Continuous scrolling
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={() => rotateView(tabId, 1)}>Rotate view clockwise</MenuItem>
            <MenuItem onClick={() => rotateView(tabId, -1)}>Rotate view counterclockwise</MenuItem>
            <MenuDivider />
            <MenuItem onClick={() => runCommand('view.readMode')}>Read mode</MenuItem>
            <MenuItem secondaryContent={check(fullScreen)} onClick={() => runCommand('view.fullScreen')}>
              Full screen
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>

      <div className={styles.group}>
        <Tooltip content="Zoom out" relationship="label">
          <Button className={styles.small} size="small" appearance="subtle" icon={<ZoomOut16Regular />} aria-label="Zoom out" onClick={() => zoomBy(tabId, -1)} />
        </Tooltip>
        <Slider
          className={styles.slider}
          size="small"
          min={0}
          max={100}
          step={1}
          value={Math.min(100, Math.max(0, toSlider(zoom)))}
          aria-label="Zoom"
          onChange={(_event, data) => setZoom(tabId, fromSlider(data.value))}
        />
        <Tooltip content="Zoom in" relationship="label">
          <Button className={styles.small} size="small" appearance="subtle" icon={<ZoomIn16Regular />} aria-label="Zoom in" onClick={() => zoomBy(tabId, 1)} />
        </Tooltip>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button className={`${styles.small} ${styles.percent}`} size="small" appearance="subtle" iconPosition="after" icon={<ChevronDown16Regular />} aria-label="Zoom level">
              {percent}
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem secondaryContent={check(view.zoomMode === 'fit-width')} onClick={() => setZoomMode(tabId, 'fit-width')}>
                Fit width
              </MenuItem>
              <MenuItem secondaryContent={check(view.zoomMode === 'fit-page')} onClick={() => setZoomMode(tabId, 'fit-page')}>
                Fit page
              </MenuItem>
              <MenuItem secondaryContent={check(view.zoomMode === 'fit-height')} onClick={() => setZoomMode(tabId, 'fit-height')}>
                Fit height
              </MenuItem>
              <MenuItem secondaryContent={check(view.zoomMode === 'fit-content')} onClick={() => setZoomMode(tabId, 'fit-content')}>
                Fit visible content
              </MenuItem>
              <MenuDivider />
              <MenuItem secondaryContent={check(actualSize)} onClick={() => setZoom(tabId, 1)}>
                Actual size
              </MenuItem>
              {ZOOM_STEPS.filter((step) => step !== 1 && step >= 0.5 && step <= 4).map((step) => (
                <MenuItem key={step} onClick={() => setZoom(tabId, step)}>
                  {Math.round(step * 100)}%
                </MenuItem>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </div>
  )
}
