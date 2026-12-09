import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, makeStyles, mergeClasses, Slider, Spinner, Text, tokens, Tooltip } from '@fluentui/react-components'
import { ArrowRotateClockwise20Regular, ArrowRotateCounterclockwise20Regular, Delete20Regular } from '@fluentui/react-icons'
import { deletePages, movePages, rotatePages } from '../store/pages'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { PageCanvas } from './PageCanvas'

const PADDING = 24
const GAP = 14
const CELL_PADDING = 10
const LABEL_HEIGHT = 26
/** Space between a page and the edge of its tile. */
const TILE_PADDING = 12

const useStyles = makeStyles({
  // Fills the document area beside the left panel; the command bar and the panel stay in view around it.
  root: {
    position: 'absolute',
    inset: 0,
    zIndex: 20,
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: surfaces.canvas
  },
  scroller: { position: 'relative', flex: 1, overflow: 'auto', outlineStyle: 'none' },
  cell: {
    position: 'absolute',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: `${CELL_PADDING}px`,
    borderRadius: tokens.borderRadiusMedium,
    border: '2px solid transparent',
    cursor: 'pointer',
    userSelect: 'none',
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover }
  },
  selected: {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
    border: `2px solid ${tokens.colorBrandStroke1}`
  },
  // A light tile behind each page, like the page tiles of Acrobat's Organize pages; light in both themes.
  thumbBox: {
    position: 'relative',
    display: 'grid',
    placeItems: 'center',
    width: '100%',
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: '#d0d0d0'
  },
  label: {
    marginTop: '6px',
    height: `${LABEL_HEIGHT - 6}px`,
    lineHeight: `${LABEL_HEIGHT - 6}px`,
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2
  },
  actions: {
    position: 'absolute',
    top: '4px',
    right: '4px',
    zIndex: 3,
    display: 'flex',
    gap: '2px',
    padding: '2px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow8
  },
  dropBar: {
    position: 'absolute',
    top: '4px',
    bottom: '4px',
    width: '4px',
    borderRadius: '2px',
    backgroundColor: tokens.colorBrandBackground,
    zIndex: 4
  },
  zoom: {
    position: 'absolute',
    right: tokens.spacingHorizontalXL,
    bottom: tokens.spacingVerticalL,
    zIndex: 5,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: tokens.shadow8
  },
  slider: { width: '120px' },
  busy: {
    position: 'absolute',
    inset: 0,
    zIndex: 10,
    display: 'grid',
    placeItems: 'center',
    backgroundColor: 'color-mix(in srgb, var(--colorNeutralBackground1) 55%, transparent)'
  }
})

/**
 * The page grid of Organize pages, shown in the document area. Its controls are in the Organize pages panel on the left
 * (which pages are chosen, rotate, delete, extract, insert, replace); this view holds the pages themselves, with
 * selection, drag to reorder and a size slider.
 */
export function OrganizeView({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)

  const scrollRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [scrollTop, setScrollTop] = useState(0)
  const [hovered, setHovered] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const anchor = useRef(0)

  const selection = view?.pageSelection
  const selected = useMemo(() => new Set(selection ?? []), [selection])
  const thumbSize = view?.thumbSize ?? 150
  const pageCount = info?.pageCount ?? 0
  const busy = view?.busy ?? false

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = (): void => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    el.focus({ preventScroll: true })
    return () => observer.disconnect()
  }, [])

  const boxHeight = Math.round(thumbSize * 1.35)
  const cellWidth = thumbSize + 2 * CELL_PADDING
  const cellHeight = boxHeight + LABEL_HEIGHT + 2 * CELL_PADDING
  const columns = Math.max(1, Math.floor((size.width - 2 * PADDING + GAP) / (cellWidth + GAP)))
  const rows = Math.ceil(pageCount / columns)
  const rowHeight = cellHeight + GAP
  const gridWidth = columns * cellWidth + (columns - 1) * GAP
  const offsetX = Math.max(PADDING, (size.width - gridWidth) / 2)

  if (!info || !view) return null

  const first = Math.max(0, Math.floor((scrollTop - PADDING) / rowHeight) - 1)
  const last = Math.min(rows - 1, Math.ceil((scrollTop + size.height - PADDING) / rowHeight) + 1)

  const choose = (index: number, event: React.MouseEvent): void => {
    if (event.shiftKey) {
      const from = Math.min(anchor.current, index)
      const to = Math.max(anchor.current, index)
      patchView(tabId, { pageSelection: Array.from({ length: to - from + 1 }, (_, i) => from + i) })
      return
    }
    anchor.current = index
    // With multi page selection on, a click adds or removes a page; otherwise it chooses just that one.
    if (event.ctrlKey || event.metaKey || view.organizeMulti) {
      const next = new Set(selected)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      patchView(tabId, { pageSelection: [...next].sort((a, b) => a - b) })
    } else {
      patchView(tabId, { pageSelection: [index] })
    }
  }

  const selectAll = (): void => patchView(tabId, { pageSelection: Array.from({ length: pageCount }, (_, i) => i) })
  const chosen = view.pageSelection
  const hasSelection = chosen.length > 0

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (busy) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      selectAll()
    } else if (event.key === 'Delete' && hasSelection) {
      event.preventDefault()
      void deletePages(tabId, chosen)
    } else if (event.key === 'Escape') {
      if (hasSelection) patchView(tabId, { pageSelection: [] })
      else patchView(tabId, { organize: false, leftPanel: null })
    }
  }

  const onDragStart = (index: number, event: React.DragEvent): void => {
    if (busy) {
      event.preventDefault()
      return
    }
    if (!selected.has(index)) patchView(tabId, { pageSelection: [index] })
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', 'folio-pages')
  }

  const onDragOverCell = (index: number, event: React.DragEvent): void => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const bounds = event.currentTarget.getBoundingClientRect()
    setDropAt(event.clientX < bounds.left + bounds.width / 2 ? index : index + 1)
  }

  const onDrop = (event: React.DragEvent): void => {
    event.preventDefault()
    const target = dropAt
    setDropAt(null)
    const moving = useWorkspace.getState().views[tabId]?.pageSelection ?? []
    if (target !== null && moving.length > 0) void movePages(tabId, moving, target)
  }

  // Scroll while dragging near the top or bottom edge.
  const onDragOverGrid = (event: React.DragEvent): void => {
    const el = scrollRef.current
    if (!el) return
    const bounds = el.getBoundingClientRect()
    if (event.clientY < bounds.top + 48) el.scrollTop -= 24
    else if (event.clientY > bounds.bottom - 48) el.scrollTop += 24
  }

  const cells: React.JSX.Element[] = []
  for (let row = first; row <= last; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column
      if (index >= pageCount) break
      const page = info.pages[index]
      const fit = Math.min((thumbSize - 2 * TILE_PADDING) / page.width, (boxHeight - 2 * TILE_PADDING) / page.height)
      const isSelected = selected.has(index)
      cells.push(
        <div
          key={index}
          role="option"
          aria-selected={isSelected}
          aria-label={`Page ${index + 1}`}
          draggable={!busy}
          className={mergeClasses(styles.cell, isSelected && styles.selected)}
          style={{
            left: offsetX + column * (cellWidth + GAP),
            top: PADDING + row * rowHeight,
            width: cellWidth,
            height: cellHeight
          }}
          onClick={(event) => choose(index, event)}
          onMouseEnter={() => setHovered(index)}
          onMouseLeave={() => setHovered((current) => (current === index ? null : current))}
          onDragStart={(event) => onDragStart(index, event)}
          onDragOver={(event) => onDragOverCell(index, event)}
          onDrop={onDrop}
          onDragEnd={() => setDropAt(null)}
        >
          {dropAt === index && <div className={styles.dropBar} style={{ left: -(GAP / 2 + 2) }} />}
          {dropAt === index + 1 && <div className={styles.dropBar} style={{ right: -(GAP / 2 + 2) }} />}
          {hovered === index && !busy && (
            <div className={styles.actions} onClick={(event) => event.stopPropagation()}>
              <Tooltip content="Rotate page left" relationship="label">
                <Button size="small" appearance="subtle" icon={<ArrowRotateCounterclockwise20Regular />} onClick={() => void rotatePages(tabId, [index], 3)} />
              </Tooltip>
              <Tooltip content="Rotate page right" relationship="label">
                <Button size="small" appearance="subtle" icon={<ArrowRotateClockwise20Regular />} onClick={() => void rotatePages(tabId, [index], 1)} />
              </Tooltip>
              <Tooltip content="Delete page" relationship="label">
                <Button size="small" appearance="subtle" icon={<Delete20Regular />} onClick={() => void deletePages(tabId, [index])} />
              </Tooltip>
            </div>
          )}
          <div className={styles.thumbBox} style={{ height: boxHeight }}>
            <PageCanvas
              docId={info.engineId}
              pageIndex={index}
              width={Math.round(page.width * fit)}
              height={Math.round(page.height * fit)}
              priority={1}
              style={{ position: 'relative' }}
            />
          </div>
          <div className={styles.label}>{index + 1}</div>
        </div>
      )
    }
  }

  return (
    <div className={styles.root} aria-label="Organize pages">
      <div
        ref={scrollRef}
        className={styles.scroller}
        role="listbox"
        aria-multiselectable="true"
        aria-label="Pages"
        tabIndex={0}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        onKeyDown={onKeyDown}
        onClick={(event) => {
          if (event.target === event.currentTarget) patchView(tabId, { pageSelection: [] })
        }}
        onDragOver={onDragOverGrid}
        onDrop={() => setDropAt(null)}
      >
        <div
          style={{ height: PADDING * 2 + rows * rowHeight - GAP, position: 'relative' }}
          onClick={(event) => {
            if (event.target === event.currentTarget) patchView(tabId, { pageSelection: [] })
          }}
        >
          {cells}
        </div>
      </div>

      <div className={styles.zoom}>
        <Text size={200}>{chosen.length > 0 ? `${chosen.length} of ${pageCount} pages selected` : `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`}</Text>
        <Slider
          className={styles.slider}
          size="small"
          min={90}
          max={260}
          step={10}
          value={thumbSize}
          aria-label="Thumbnail size"
          onChange={(_event, data) => patchView(tabId, { thumbSize: data.value })}
        />
      </div>

      {busy && (
        <div className={styles.busy}>
          <Spinner label="Updating pages…" />
        </div>
      )}
    </div>
  )
}
