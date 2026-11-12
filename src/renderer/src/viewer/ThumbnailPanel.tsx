import { activate } from '../shell/keys'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, makeStyles, mergeClasses, tokens, Tooltip } from '@fluentui/react-components'
import { Add16Filled, ArrowRotateClockwise20Regular, ArrowRotateCounterclockwise20Regular, Delete20Regular } from '@fluentui/react-icons'
import { deletePages, insertBlankPages, rotatePages } from '../store/pages'
import { surfaces } from '../theme/surfaces'
import { useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { PageCanvas } from './PageCanvas'
import { visibleRange, type PageLayout } from './layout'

const THUMB_WIDTH = 120
/** In the Pages panel (which is wider) the thumbnails are larger. */
const EMBEDDED_THUMB_WIDTH = 168
const ROW_PADDING = 10
const LABEL_HEIGHT = 20

const useStyles = makeStyles({
  panel: {
    width: '176px',
    flexShrink: 0,
    overflowY: 'auto',
    overflowX: 'hidden',
    backgroundColor: 'color-mix(in srgb, var(--colorNeutralBackground1) 70%, transparent)',
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`
  },
  embedded: { width: '100%', flex: 1, minHeight: 0, borderRight: 'none', backgroundColor: 'transparent' },
  list: { position: 'relative' },
  plus: {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 2,
    width: '20px',
    height: '20px',
    padding: 0,
    display: 'grid',
    placeItems: 'center',
    border: 'none',
    borderRadius: '50%',
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    cursor: 'pointer',
    opacity: 0,
    transition: 'opacity 100ms'
  },
  hoverTools: {
    position: 'absolute',
    top: '10px',
    zIndex: 2,
    display: 'flex',
    flexDirection: 'column',
    padding: '2px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: surfaces.panel,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: tokens.shadow8,
    opacity: 0,
    transition: 'opacity 100ms'
  },
  withTools: { ':hover .thumb-hover': { opacity: 1 } },
  item: {
    position: 'absolute',
    left: 0,
    right: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    boxSizing: 'border-box',
    cursor: 'pointer',
    borderRadius: tokens.borderRadiusMedium,
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover }
  },
  selected: {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundSelected }
  },
  thumb: { outlineOffset: '2px' },
  thumbSelected: { outline: `2px solid ${tokens.colorBrandStroke1}` },
  label: {
    height: `${LABEL_HEIGHT}px`,
    lineHeight: `${LABEL_HEIGHT}px`,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2
  }
})

export function ThumbnailPanel({ tabId, embedded }: { tabId: string; embedded?: boolean }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const currentPage = useWorkspace((s) => s.views[tabId]?.currentPage ?? 0)
  const scrollToPage = useWorkspace((s) => s.scrollToPage)
  const revisions = useMarkup((s) => s.docs[tabId]?.revisions)
  const panelRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(0)

  const thumbWidth = embedded ? EMBEDDED_THUMB_WIDTH : THUMB_WIDTH
  const layout = useMemo<PageLayout | null>(() => {
    if (!info) return null
    const offsets: number[] = []
    const heights: number[] = []
    const widths: number[] = []
    let y = ROW_PADDING
    for (const page of info.pages) {
      const thumbHeight = (thumbWidth * page.height) / page.width
      offsets.push(y)
      heights.push(thumbHeight + LABEL_HEIGHT + 2 * ROW_PADDING)
      widths.push(thumbWidth)
      y += thumbHeight + LABEL_HEIGHT + 2 * ROW_PADDING
    }
    offsets.push(y)
    return { offsets, heights, widths, total: y }
  }, [info, thumbWidth])

  useEffect(() => {
    const el = panelRef.current
    if (!el) return
    const measure = (): void => setHeight(el.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Keep the current page's thumbnail in view as the user scrolls the document.
  useEffect(() => {
    const el = panelRef.current
    if (!el || !layout || currentPage >= layout.heights.length) return
    const top = layout.offsets[currentPage] - ROW_PADDING
    const bottom = top + layout.heights[currentPage]
    if (top < el.scrollTop) el.scrollTop = top
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight
  }, [currentPage, layout])

  if (!info || !layout) return null

  const [first, last] = visibleRange(layout, scrollTop, height, height / 2)
  const items: React.JSX.Element[] = []
  for (let index = first; index <= last; index++) {
    const selected = index === currentPage
    const pageHeight = layout.heights[index] - LABEL_HEIGHT - 2 * ROW_PADDING
    items.push(
      <div
        key={index}
        className={mergeClasses(styles.item, selected && styles.selected, embedded && styles.withTools)}
        style={{ top: layout.offsets[index] - ROW_PADDING, height: layout.heights[index], paddingTop: ROW_PADDING }}
        onClick={() => scrollToPage(tabId, index)}
        onKeyDown={activate(() => scrollToPage(tabId, index))}
        tabIndex={0}
        role="button"
        aria-label={`Go to page ${index + 1}`}
        aria-current={selected ? 'page' : undefined}
      >
        <PageCanvas
          docId={info.engineId}
          pageIndex={index}
          width={thumbWidth}
          height={pageHeight}
          priority={1}
          revision={revisions?.[index] ?? 0}
          className={mergeClasses(styles.thumb, selected && styles.thumbSelected)}
          style={{ position: 'relative' }}
        />
        <span className={styles.label}>{index + 1}</span>
        {embedded && (
          <>
            <button
              type="button"
              className={mergeClasses('thumb-hover', styles.plus)}
              style={{ top: index === 0 ? 0 : -8 }}
              aria-label={`Insert a blank page before page ${index + 1}`}
              title="Insert a blank page here"
              onClick={(event) => {
                event.stopPropagation()
                void insertBlankPages(tabId, index - 1)
              }}
            >
              <Add16Filled />
            </button>
            <div className={mergeClasses('thumb-hover', styles.hoverTools)} style={{ left: `calc(50% + ${thumbWidth / 2 + 8}px)` }} onClick={(event) => event.stopPropagation()}>
              <Tooltip content="Rotate clockwise" relationship="label" positioning="after">
                <Button appearance="subtle" size="small" icon={<ArrowRotateClockwise20Regular />} aria-label={`Rotate page ${index + 1} clockwise`} onClick={() => void rotatePages(tabId, [index], 1)} />
              </Tooltip>
              <Tooltip content="Rotate counter-clockwise" relationship="label" positioning="after">
                <Button appearance="subtle" size="small" icon={<ArrowRotateCounterclockwise20Regular />} aria-label={`Rotate page ${index + 1} counter-clockwise`} onClick={() => void rotatePages(tabId, [index], 3)} />
              </Tooltip>
              <Tooltip content="Delete page" relationship="label" positioning="after">
                <Button appearance="subtle" size="small" icon={<Delete20Regular />} aria-label={`Delete page ${index + 1}`} onClick={() => void deletePages(tabId, [index])} />
              </Tooltip>
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <div
      ref={panelRef}
      className={mergeClasses(styles.panel, embedded && styles.embedded)}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      aria-label="Page thumbnails"
    >
      <div className={styles.list} style={{ height: layout.total }}>
        {items}
      </div>
    </div>
  )
}
