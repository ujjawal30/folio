import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button, makeStyles, tokens } from '@fluentui/react-components'
import { clampZoom, useWorkspace } from '../store/workspace'
import { setZoom } from '../store/actions'
import { loadAllMarkup, loadPageMarkup, useMarkup } from '../store/markup'
import { isAllowed } from '../store/permissions'
import { AnnotationLayer } from './AnnotationLayer'
import { FormAuthorLayer } from './FormAuthorLayer'
import { SignatureBar } from './SignatureBar'
import { TextEditLayer } from './TextEditLayer'
import { FormBar } from './FormBar'
import { FormLayer } from './FormLayer'
import { EditSelectionLayer } from './EditSelectionLayer'
import { ImageEditLayer } from './ImageEditLayer'
import { LinkLayer } from './LinkLayer'
import { PlaceLayer } from './PlaceLayer'
import { OrganizeView } from './OrganizeView'
import { isTextMarkupTool } from './markupTools'
import { PageCanvas } from './PageCanvas'
import { applyTextMarkup, applyTextRedaction } from './selectionMarkup'
import { SearchBar } from './SearchBar'
import { SearchHighlights, type PageMatch } from './SearchHighlights'
import { TextLayer } from './TextLayer'
import { CommandBar } from './CommandBar'
import { LeftPanelHost, RightPanelHost } from './panels/PanelHosts'
import { CreateLinkDialog } from './CreateLinkDialog'
import { PageContextMenu, type ContextTarget } from './PageContextMenu'
import { selectedTextRects } from './selectionMarkup'
import { QuickPalette } from './QuickPalette'
import { SelectionPopup } from './SelectionPopup'
import { RightRail } from './RightRail'
import { surfaces } from '../theme/surfaces'
import { formatPageSize, useSettings } from '../store/preferences'
import {
  computeLayout,
  CSS_PX_PER_POINT,
  fromShown,
  pageAt,
  PAGE_GAP,
  PAGE_PADDING,
  rowExtent,
  shown,
  toShown,
  turnTransform,
  visibleRange,
  type LayoutOptions
} from './layout'
import { AreaOverlay, type Area } from './AreaOverlay'
import { measureContent, type ContentBox } from './contentBox'
import { getEngine } from '../engine/pdfiumEngine'

const useStyles = makeStyles({
  shell: { position: 'relative', height: '100%', minHeight: 0 },
  root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
  body: { display: 'flex', flex: 1, minHeight: 0 },
  main: { position: 'relative', display: 'flex', flex: 1, minWidth: 0 },
  scroller: {
    flex: 1,
    minWidth: 0,
    overflow: 'auto',
    backgroundColor: surfaces.canvas,
    outlineStyle: 'none'
  },
  canvas: { position: 'relative', margin: '0 auto' },
  panOverlay: { position: 'absolute', inset: 0, zIndex: 15, cursor: 'grab' },
  sizeBadge: {
    position: 'absolute',
    left: tokens.spacingHorizontalM,
    bottom: tokens.spacingVerticalM,
    zIndex: 5,
    padding: `2px ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'color-mix(in srgb, var(--colorNeutralBackground1) 85%, transparent)',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
    pointerEvents: 'none'
  },
  exitRead: { position: 'absolute', top: tokens.spacingVerticalM, right: '28px', zIndex: 20 }
})

const SCROLL_SUPPRESS_MS = 400

export function DocumentView({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const view = useWorkspace((s) => s.views[tabId])
  const activeTabId = useWorkspace((s) => s.activeTabId)
  const patchView = useWorkspace((s) => s.patchView)
  const showBadge = useSettings((s) => s.settings.showSizeBadge)
  const units = useSettings((s) => s.settings.units)

  const scrollerRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const [contextTarget, setContextTarget] = useState<ContextTarget | null>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [scrollTop, setScrollTop] = useState(0)
  // Where the top of the viewport sits in the document, kept across zooms.
  const anchor = useRef({ page: 0, fraction: 0 })
  const suppressPageUpdateUntil = useRef(0)
  const isActive = activeTabId === tabId

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const measure = (): void => setViewport({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const pages = info?.pages
  const turn = view?.viewRotation ?? 0
  const options = useMemo<LayoutOptions>(
    () => ({ arrangement: view?.pageLayout ?? 'single', cover: view?.cover ?? false, turn }),
    [view?.pageLayout, view?.cover, turn]
  )
  const extent = useMemo(() => rowExtent(pages ?? [], options), [pages, options])
  const [contentBoxes, setContentBoxes] = useState<Record<number, ContentBox>>({})
  /** A point of a page (in points) to bring to the middle of the view once the layout has changed (marquee zoom). */
  const pendingFocus = useRef<{ page: number; x: number; y: number } | null>(null)

  // Fit visible content needs to know where each page's content lies; measured when asked for, forgotten when the file changes.
  const currentPage = view?.currentPage ?? 0
  const wantsContent = view?.zoomMode === 'fit-content'
  const engineId = info?.engineId
  useEffect(() => setContentBoxes({}), [engineId, pages])
  useEffect(() => {
    if (!wantsContent || !info || contentBoxes[currentPage] || !info.pages[currentPage]) return
    let current = true
    void measureContent(info.engineId, currentPage, info.pages[currentPage]).then((box) => {
      if (current) setContentBoxes((boxes) => ({ ...boxes, [currentPage]: box }))
    })
    return () => {
      current = false
    }
  }, [wantsContent, info, currentPage, contentBoxes])

  // Resolve the fit modes into a concrete zoom.
  const effectiveZoom = useMemo(() => {
    if (!view) return 1
    if (view.zoomMode === 'custom') return clampZoom(view.zoom)
    if (viewport.width === 0) return view.effectiveZoom
    const gaps = PAGE_GAP * (extent.columns - 1)
    const fitWidth = (viewport.width - 2 * PAGE_PADDING - gaps) / (extent.width * CSS_PX_PER_POINT)
    const fitHeight = (viewport.height - 2 * PAGE_PADDING) / (extent.height * CSS_PX_PER_POINT)
    if (view.zoomMode === 'fit-width') return clampZoom(fitWidth)
    if (view.zoomMode === 'fit-height') return clampZoom(fitHeight)
    if (view.zoomMode === 'fit-content') {
      const box = contentBoxes[view.currentPage]
      if (!box) return clampZoom(fitWidth)
      const boxWidth = turn === 90 || turn === 270 ? box.height : box.width
      return clampZoom((viewport.width - 2 * PAGE_PADDING - gaps) / (boxWidth * extent.columns * CSS_PX_PER_POINT))
    }
    return clampZoom(Math.min(fitWidth, fitHeight))
  }, [view, viewport, extent, contentBoxes, turn])

  useEffect(() => {
    if (view && Math.abs(view.effectiveZoom - effectiveZoom) > 0.0005) {
      patchView(tabId, { effectiveZoom })
    }
  }, [effectiveZoom, view, patchView, tabId])

  const scale = effectiveZoom * CSS_PX_PER_POINT
  const layout = useMemo(() => computeLayout(pages ?? [], scale, options), [pages, scale, options])
  const innerWidth = Math.max(viewport.width, (layout.contentWidth ?? 0) + 2 * PAGE_PADDING)
  const pageLeft = (index: number): number => (innerWidth - (layout.rowWidths?.[index] ?? layout.widths[index])) / 2 + (layout.lefts?.[index] ?? 0)

  const matches = view?.search.matches
  const matchesByPage = useMemo(() => {
    const byPage = new Map<number, PageMatch[]>()
    matches?.forEach((match, index) => {
      const list = byPage.get(match.page)
      if (list) list.push({ index, match })
      else byPage.set(match.page, [{ index, match }])
    })
    return byPage
  }, [matches])

  // Keep the same part of the document in view when the zoom changes (or bring a chosen point to the middle).
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el || !pages) return
    const focus = pendingFocus.current
    if (focus && focus.page < layout.heights.length) {
      pendingFocus.current = null
      const at = toShown(turn, focus.x * scale, focus.y * scale, pages[focus.page].width * scale, pages[focus.page].height * scale)
      el.scrollLeft = Math.max(0, pageLeft(focus.page) + at.x - el.clientWidth / 2)
      el.scrollTop = Math.max(0, layout.offsets[focus.page] + at.y - el.clientHeight / 2)
      return
    }
    // Fit visible content: slide sideways so the content, not the margin, is what shows.
    const box = view?.zoomMode === 'fit-content' ? contentBoxes[view.currentPage] : undefined
    if (box) {
      const page = pages[view!.currentPage]
      const a = toShown(turn, box.x * scale, box.y * scale, page.width * scale, page.height * scale)
      const b = toShown(turn, (box.x + box.width) * scale, (box.y + box.height) * scale, page.width * scale, page.height * scale)
      el.scrollLeft = Math.max(0, pageLeft(view!.currentPage) + Math.min(a.x, b.x) - PAGE_PADDING)
    }
    if (el.scrollTop === 0) return
    const { page, fraction } = anchor.current
    if (page >= layout.heights.length) return
    el.scrollTop = layout.offsets[page] + fraction * layout.heights[page]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, contentBoxes])

  const onScroll = (): void => {
    const el = scrollerRef.current
    if (!el || !info) return
    setScrollTop(el.scrollTop)
    const index = pageAt(layout, el.scrollTop)
    anchor.current = {
      page: index,
      fraction: (el.scrollTop - layout.offsets[index]) / Math.max(1, layout.heights[index])
    }
    if (performance.now() < suppressPageUpdateUntil.current) return
    const current = pageAt(layout, el.scrollTop + el.clientHeight / 3)
    if (current !== view?.currentPage) patchView(tabId, { currentPage: current })
  }

  // Programmatic navigation (toolbar, thumbnails, keyboard).
  const request = view?.scrollRequest
  useEffect(() => {
    const el = scrollerRef.current
    if (!el || !request) return
    suppressPageUpdateUntil.current = performance.now() + SCROLL_SUPPRESS_MS
    // With a point on the page (a search match), put it a third of the way down the viewport.
    const target =
      request.y === undefined
        ? layout.offsets[request.page] - PAGE_PADDING / 2
        : layout.offsets[request.page] + request.y * scale - el.clientHeight / 3
    el.scrollTop = Math.max(0, target)
    patchView(tabId, { currentPage: request.page })
    // Only react to a new request, not to layout changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.nonce])

  // Ctrl + wheel zooms, like every PDF viewer. With scrolling off, the wheel moves within a page and then turns to the next.
  const latest = useRef({ layout, view })
  latest.current = { layout, view }
  const flipLock = useRef(0)
  const flipTo = (direction: 1 | -1): void => {
    const el = scrollerRef.current
    const { layout: current } = latest.current
    if (!el) return
    const here = pageAt(current, el.scrollTop + el.clientHeight / 3)
    const start = current.rowStart?.[here] ?? here
    const end = current.rowEnd?.[here] ?? here
    const target = direction > 0 ? end + 1 : (current.rowStart?.[start - 1] ?? start - 1)
    if (target >= 0 && target < current.heights.length) useWorkspace.getState().scrollToPage(tabId, target)
  }
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const onWheel = (event: WheelEvent): void => {
      if (event.ctrlKey) {
        event.preventDefault()
        const zoom = useWorkspace.getState().views[tabId]?.effectiveZoom ?? 1
        setZoom(tabId, zoom * Math.exp(-event.deltaY * 0.0015))
        return
      }
      const { layout: current, view: currentView } = latest.current
      if (!currentView || currentView.scrolling || event.shiftKey) return
      event.preventDefault()
      const here = pageAt(current, el.scrollTop + el.clientHeight / 3)
      const start = current.rowStart?.[here] ?? here
      const end = current.rowEnd?.[here] ?? here
      const top = current.rowTop?.[start] ?? current.offsets[start]
      let bottom = top
      for (let index = start; index <= end; index++) bottom = Math.max(bottom, current.offsets[index] + current.heights[index])
      const minTop = Math.max(0, top - PAGE_PADDING)
      const maxTop = Math.max(minTop, bottom + PAGE_PADDING - el.clientHeight)
      const next = el.scrollTop + event.deltaY
      if (next >= minTop && next <= maxTop) el.scrollTop = next
      else if (event.deltaY > 0 && el.scrollTop < maxTop - 1) el.scrollTop = maxTop
      else if (event.deltaY < 0 && el.scrollTop > minTop + 1) el.scrollTop = minTop
      else if (performance.now() >= flipLock.current) {
        flipLock.current = performance.now() + 350
        flipTo(event.deltaY > 0 ? 1 : -1)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId])

  useEffect(() => {
    if (isActive) scrollerRef.current?.focus({ preventScroll: true })
  }, [isActive])

  const [first, last] = useMemo(
    () => visibleRange(layout, scrollTop, viewport.height, viewport.height),
    [layout, scrollTop, viewport.height]
  )
  const revisions = useMarkup((s) => s.docs[tabId]?.revisions)

  // Read the annotations and form fields of the pages being shown, and the rest in the background.
  useEffect(() => {
    for (let index = first; index <= last; index++) void loadPageMarkup(tabId, index)
  }, [tabId, first, last])
  useEffect(() => {
    void loadAllMarkup(tabId)
  }, [tabId])

  if (!info || !view) return null

  // The Pan tool: dragging the page moves the scroller instead of selecting.
  const startPan = (event: React.MouseEvent): void => {
    const el = scrollerRef.current
    if (!el || event.button !== 0) return
    event.preventDefault()
    const from = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop }
    const move = (e: MouseEvent): void => {
      el.scrollLeft = from.left - (e.clientX - from.x)
      el.scrollTop = from.top - (e.clientY - from.y)
    }
    const stop = (): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', stop)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
  }

  /** The page under a point of the scrolled content, and the point on it in page points (the page's own directions). */
  const locate = (x: number, y: number, only?: number): { page: number; point: { x: number; y: number } } => {
    const start = pageAt(layout, y)
    const end = layout.rowEnd?.[start] ?? start
    let page = only ?? start
    if (only === undefined) {
      for (let index = start; index <= end; index++) {
        if (x >= pageLeft(index)) page = index
      }
    }
    const size = info.pages[page]
    const local = fromShown(turn, x - pageLeft(page), y - layout.offsets[page], size.width * scale, size.height * scale)
    return { page, point: { x: local.x / scale, y: local.y / scale } }
  }

  // The area tools: zoom into a dragged rectangle, or copy it as a picture.
  const onArea = (area: Area): void => {
    const tool = view.areaTool
    patchView(tabId, { areaTool: null })
    if (tool === 'zoom') {
      const centre = locate(area.x + area.width / 2, area.y + area.height / 2)
      // A click (no real rectangle) zooms in a step on that spot.
      const factor = area.width < 8 || area.height < 8 ? 2 : Math.min(viewport.width / area.width, viewport.height / area.height) * 0.96
      pendingFocus.current = { page: centre.page, x: centre.point.x, y: centre.point.y }
      setTimeout(() => (pendingFocus.current = null), 400)
      setZoom(tabId, effectiveZoom * factor)
    } else if (tool === 'snapshot') {
      void copyArea(area)
    }
  }

  const copyArea = async (area: Area): Promise<void> => {
    const { notify } = useWorkspace.getState()
    if (area.width < 4 || area.height < 4) {
      notify('info', 'Drag a rectangle on the page to copy it as a picture.')
      return
    }
    const first = locate(area.x, area.y)
    const second = locate(area.x + area.width, area.y + area.height, first.page)
    const size = info.pages[first.page]
    const x0 = Math.max(0, Math.min(first.point.x, second.point.x))
    const y0 = Math.max(0, Math.min(first.point.y, second.point.y))
    const x1 = Math.min(size.width, Math.max(first.point.x, second.point.x))
    const y1 = Math.min(size.height, Math.max(first.point.y, second.point.y))
    if (x1 - x0 < 2 || y1 - y0 < 2) return
    try {
      const bitmap = await getEngine().renderPage(info.engineId, first.page, Math.min(4000, Math.round(size.width * 3)), 2).promise
      try {
        const ratio = bitmap.width / size.width
        const canvas = new OffscreenCanvas(Math.max(1, Math.round((x1 - x0) * ratio)), Math.max(1, Math.round((y1 - y0) * ratio)))
        const context = canvas.getContext('2d')!
        context.fillStyle = '#fff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(bitmap, x0 * ratio, y0 * ratio, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height)
        const png = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
        const ok = await window.api.writeClipboardImage(png)
        notify(ok ? 'info' : 'warning', ok ? 'Copied the area to the clipboard as a picture.' : 'The picture could not be put on the clipboard.')
      } finally {
        bitmap.close()
      }
    } catch (error) {
      notify('error', `Could not copy the area. ${String(error)}`)
    }
  }

  // Right-click: Acrobat's menu, opened at the pointer, remembering which page and point were clicked.
  const openContextMenu = (event: React.MouseEvent): void => {
    const el = scrollerRef.current
    if (!el || view.organize) return
    event.preventDefault()
    const bounds = el.getBoundingClientRect()
    const found = locate(event.clientX - bounds.left + el.scrollLeft, event.clientY - bounds.top + el.scrollTop)
    setContextTarget({
      x: event.clientX,
      y: event.clientY,
      page: found.page,
      point: { x: Math.max(0, found.point.x), y: Math.max(0, found.point.y) },
      selection: window.getSelection()?.toString() ?? '',
      rects: selectedTextRects(info.engineId)
    })
  }

  const rendered: React.JSX.Element[] = []
  for (let index = first; index <= last; index++) {
    rendered.push(
      <PageCanvas
        key={index}
        docId={info.engineId}
        pageIndex={index}
        width={info.pages[index].width * scale}
        height={info.pages[index].height * scale}
        revision={revisions?.[index] ?? 0}
        turn={turn}
        style={{
          top: layout.offsets[index],
          left: pageLeft(index),
          transformOrigin: '0 0',
          transform: turnTransform(turn, info.pages[index].width * scale, info.pages[index].height * scale)
        }}
      >
        {matchesByPage.has(index) && (
          <SearchHighlights
            matches={matchesByPage.get(index) ?? []}
            currentIndex={view.search.current}
            scale={scale}
          />
        )}
        <TextLayer docId={info.engineId} pageIndex={index} scale={scale} allowCopy={isAllowed(info.security, 'copy')} />
        {/* After the text layer, which would otherwise cover the fields and take their clicks. */}
        <FormLayer tabId={tabId} page={index} scale={scale} />
        <AnnotationLayer tabId={tabId} page={index} scale={scale} />
        <FormAuthorLayer tabId={tabId} page={index} scale={scale} />
        <EditSelectionLayer tabId={tabId} page={index} scale={scale} />
        <LinkLayer tabId={tabId} page={index} scale={scale} />
        <ImageEditLayer tabId={tabId} page={index} scale={scale} />
        <TextEditLayer tabId={tabId} page={index} scale={scale} />
        <PlaceLayer tabId={tabId} page={index} scale={scale} />
      </PageCanvas>
    )
  }

  return (
    <div className={styles.shell}>
      <div className={styles.root}>
      {!view.readMode && (
        <CommandBar tabId={tabId} />
      )}
      <FormBar tabId={tabId} />
      <SignatureBar tabId={tabId} />
      <div className={styles.body}>
        {!view.readMode && <LeftPanelHost tabId={tabId} />}
        <div className={styles.main} ref={mainRef}>
          <div
            ref={scrollerRef}
            className={styles.scroller}
            tabIndex={0}
            style={view.scrolling ? undefined : { overflowY: 'hidden' }}
            onKeyDown={(event) => {
              if (view.scrolling || event.ctrlKey || event.altKey) return
              if (event.key === 'PageDown') {
                event.preventDefault()
                flipTo(1)
              } else if (event.key === 'PageUp') {
                event.preventDefault()
                flipTo(-1)
              }
            }}
            onScroll={onScroll}
            onContextMenu={openContextMenu}
            onMouseUp={() => {
              // With a text tool armed, selecting text marks it up as soon as the mouse is released.
              if (view.mode === 'comment' && isTextMarkupTool(view.tool)) {
                void applyTextMarkup(tabId, view.tool as 'highlight')
              } else if (view.mode === 'redact' && view.tool === 'redact-text') {
                void applyTextRedaction(tabId)
              }
            }}
            role="region"
            aria-label={`Document ${info.name}`}
          >
            <div className={styles.canvas} style={{ width: innerWidth, height: layout.total }}>
              {rendered}
              {view.panTool && <div className={styles.panOverlay} onMouseDown={startPan} />}
              {view.areaTool && <AreaOverlay onDone={onArea} />}
            </div>
          </div>
          {/* The Organize pages grid takes the place of the reading view; the command bar and left panel stay. */}
          {view.organize && <OrganizeView tabId={tabId} />}
          {!view.organize && <SearchBar tabId={tabId} />}
          {!view.readMode && !view.organize && <QuickPalette tabId={tabId} />}
          {!view.readMode && !view.organize && !contextTarget && <SelectionPopup tabId={tabId} container={mainRef} />}
          <PageContextMenu tabId={tabId} target={contextTarget} onClose={() => setContextTarget(null)} />
          <CreateLinkDialog />
          {showBadge && !view.readMode && !view.organize && info.pages[view.currentPage] && (
            <div className={styles.sizeBadge}>
              {formatPageSize(shown(info.pages[view.currentPage], turn).width, shown(info.pages[view.currentPage], turn).height, units)}
            </div>
          )}
          {view.readMode && (
            <Button className={styles.exitRead} size="small" onClick={() => patchView(tabId, { readMode: false })}>
              Exit read mode
            </Button>
          )}
        </div>
        {!view.readMode && (
          <>
            <RightPanelHost tabId={tabId} />
            <RightRail tabId={tabId} />
          </>
        )}
      </div>
      </div>
    </div>
  )
}
