import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, makeStyles, mergeClasses, Popover, PopoverSurface, PopoverTrigger, Text, tokens, Tooltip } from '@fluentui/react-components'
import { Checkmark16Regular, ChevronDown16Regular, Search16Regular, Settings20Regular } from '@fluentui/react-icons'
import { useMarkup } from '../store/markup'
import { useWorkspace, type Tab } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { elevation, radius } from '../theme/tokens'
import { ToolIcon } from '../tools/toolIcons'
import appLogo from '@assets/folio.targetsize-24.png'
import pdfDocIcon20 from '@assets/pdf-doc.targetsize-20.png'
import { HOME_TAB_WIDTH, TabItem } from './TabItem'

const FADE = 28

const useStyles = makeStyles({
  wrap: { position: 'relative', display: 'flex', alignItems: 'flex-end', flex: '0 1 auto', minWidth: 0, height: '100%' },
  scroller: {
    position: 'relative',
    display: 'flex',
    alignItems: 'flex-end',
    gap: '2px',
    minWidth: 0,
    height: '100%',
    overflowX: 'auto',
    overflowY: 'hidden',
    scrollbarWidth: 'none',
    '::-webkit-scrollbar': { display: 'none' }
  },
  fadeLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: `${HOME_TAB_WIDTH}px`,
    width: `${FADE}px`,
    zIndex: 3,
    pointerEvents: 'none',
    backgroundImage: `linear-gradient(to right, ${surfaces.titleBar}, transparent)`
  },
  fadeRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: `${FADE}px`,
    zIndex: 3,
    pointerEvents: 'none',
    backgroundImage: `linear-gradient(to left, ${surfaces.titleBar}, transparent)`
  },
  list: {
    width: '320px',
    maxHeight: '400px',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    padding: tokens.spacingVerticalXS,
    boxShadow: elevation.raised
  },
  rows: { overflowY: 'auto', display: 'flex', flexDirection: 'column' },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  rowActive: { backgroundColor: surfaces.selected },
  rowIcon: { display: 'inline-grid', placeItems: 'center', width: '16px', height: '16px', flexShrink: 0, '& svg': { width: '16px', height: '16px' } },
  rowTitle: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  dirty: { width: '8px', height: '8px', borderRadius: radius.pill, backgroundColor: tokens.colorBrandForeground1, flexShrink: 0 },
  empty: { padding: tokens.spacingVerticalM, textAlign: 'center', color: tokens.colorNeutralForeground3 }
})

/** Tab drag and drop (moving a tab in the strip). The store keeps pinned tabs ahead of the others. */
function useTabDrag(): {
  overId: string | null
  dragId: string | null
  propsFor(id: string): React.HTMLAttributes<HTMLDivElement> & { draggable: boolean }
} {
  const moveTab = useWorkspace((s) => s.moveTab)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const reset = (): void => {
    setDragId(null)
    setOverId(null)
  }
  return {
    dragId,
    overId,
    propsFor: (id) => ({
      draggable: true,
      onDragStart: () => setDragId(id),
      onDragOver: (event) => {
        if (dragId) {
          event.preventDefault()
          setOverId(id)
        }
      },
      onDrop: (event) => {
        event.preventDefault()
        if (dragId) moveTab(dragId, id)
        reset()
      },
      onDragEnd: reset
    })
  }
}

/** The icon of a tab in the all-tabs list. */
function RowIcon({ tab }: { tab: Tab }): React.JSX.Element {
  if (tab.kind === 'home') return <img src={appLogo} alt="" width={16} height={16} />
  if (tab.kind === 'settings') return <Settings20Regular />
  if (tab.kind === 'toolpage' && tab.toolId) return <ToolIcon id={tab.toolId} />
  return <img src={pdfDocIcon20} alt="" width={16} height={16} style={{ objectFit: 'contain' }} />
}

/** "All tabs": a list of every open tab, with a search box once there are many. */
export function AllTabsMenu(): React.JSX.Element {
  const styles = useStyles()
  const tabs = useWorkspace((s) => s.tabs)
  const activeTabId = useWorkspace((s) => s.activeTabId)
  const setActiveTab = useWorkspace((s) => s.setActiveTab)
  const dirtyDocs = useMarkup((s) => s.docs)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const shown = useMemo(() => tabs.filter((tab) => needle === '' || tab.title.toLowerCase().includes(needle)), [tabs, needle])

  return (
    <Popover
      open={open}
      onOpenChange={(_event, data) => {
        setOpen(data.open)
        if (data.open) setQuery('')
      }}
      positioning="below-end"
    >
      <PopoverTrigger disableButtonEnhancement>
        <Tooltip content="All tabs" relationship="label">
          <Button className="no-drag" appearance="subtle" size="small" icon={<ChevronDown16Regular />} aria-label="All tabs" />
        </Tooltip>
      </PopoverTrigger>
      <PopoverSurface className={styles.list} aria-label="All tabs">
        {tabs.length > 6 && <Input size="small" contentBefore={<Search16Regular />} placeholder="Search tabs" aria-label="Search tabs" value={query} onChange={(_event, data) => setQuery(data.value)} />}
        <div className={styles.rows} role="listbox" aria-label="Open tabs">
          {shown.length === 0 && <Text className={styles.empty}>No matching tabs</Text>}
          {shown.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="option"
              aria-selected={tab.id === activeTabId}
              className={mergeClasses(styles.row, tab.id === activeTabId && styles.rowActive)}
              onClick={() => {
                setActiveTab(tab.id)
                setOpen(false)
              }}
            >
              <span className={styles.rowIcon}>
                <RowIcon tab={tab} />
              </span>
              <span className={styles.rowTitle}>{tab.title}</span>
              {dirtyDocs[tab.id]?.dirty && <span className={styles.dirty} title="Unsaved changes" />}
              {tab.id === activeTabId && <Checkmark16Regular />}
            </button>
          ))}
        </div>
      </PopoverSurface>
    </Popover>
  )
}

/**
 * The tabs: Home stays at the left, pinned tabs follow, then the documents. Tabs shrink down to a minimum width
 * and then the strip scrolls (the mouse wheel scrolls it sideways), with a fade at an edge that has more behind it.
 * The active tab is always brought into view.
 */
export function TabStrip(): React.JSX.Element {
  const styles = useStyles()
  const tabs = useWorkspace((s) => s.tabs)
  const activeTabId = useWorkspace((s) => s.activeTabId)
  const setActiveTab = useWorkspace((s) => s.setActiveTab)
  const drag = useTabDrag()
  const scroller = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  useEffect(() => {
    const element = scroller.current
    if (!element) return
    const measure = (): void => setEdges({ left: element.scrollLeft > HOME_TAB_WIDTH / 2, right: element.scrollLeft + element.clientWidth < element.scrollWidth - 1 })
    measure()
    element.addEventListener('scroll', measure, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    for (const child of Array.from(element.children)) observer.observe(child)
    return () => {
      element.removeEventListener('scroll', measure)
      observer.disconnect()
    }
  }, [tabs.length])

  // Keep the active tab on screen (past the Home tab, which sticks to the left edge).
  useEffect(() => {
    const element = scroller.current
    const tab = element?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(activeTabId)}"]`)
    if (!element || !tab) return
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left - HOME_TAB_WIDTH - FADE < element.scrollLeft) element.scrollTo({ left: Math.max(0, left - HOME_TAB_WIDTH - FADE) })
    else if (right + FADE > element.scrollLeft + element.clientWidth) element.scrollTo({ left: right + FADE - element.clientWidth })
  }, [activeTabId, tabs.length])

  const moveFocus = (key: string, from: HTMLElement): void => {
    const strip = Array.from(scroller.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])
    const at = strip.indexOf(from)
    const next = key === 'Home' ? 0 : key === 'End' ? strip.length - 1 : (at + (key === 'ArrowRight' ? 1 : -1) + strip.length) % strip.length
    strip[next]?.focus()
  }

  return (
    <div className={styles.wrap}>
      <div
        ref={scroller}
        className={styles.scroller}
        role="tablist"
        aria-label="Open tabs"
        onWheel={(event) => {
          // A vertical wheel turn scrolls the strip sideways.
          if (scroller.current && Math.abs(event.deltaY) > Math.abs(event.deltaX)) scroller.current.scrollLeft += event.deltaY
        }}
      >
        {tabs.map((tab) => (
          <TabItem
            key={tab.id}
            tab={tab}
            active={tab.id === activeTabId}
            dropTarget={drag.overId === tab.id && drag.dragId !== null && drag.dragId !== tab.id}
            onActivate={() => setActiveTab(tab.id)}
            dragProps={drag.propsFor(tab.id)}
            onArrow={moveFocus}
          />
        ))}
      </div>
      {edges.left && <span className={styles.fadeLeft} aria-hidden />}
      {edges.right && <span className={styles.fadeRight} aria-hidden />}
    </div>
  )
}
