import { useState } from 'react'
import { makeStyles, mergeClasses, tokens, Tooltip } from '@fluentui/react-components'
import { AppsList20Regular, Dismiss12Regular, Home20Regular, Star16Filled, Star16Regular } from '@fluentui/react-icons'
import { useWorkspace, type Tab } from '../store/workspace'
import { requestCloseTab } from '../store/edits'
import { useMarkup } from '../store/markup'
import { ToolIcon } from '../tools/toolIcons'
import { surfaces, layout } from '../theme/surfaces'
import { CreateButton, MainMenu } from './MainMenu'

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'flex-end',
    height: `${layout.titleBarHeight}px`,
    flexShrink: 0,
    boxSizing: 'border-box',
    // Keep clear of the native minimise / maximise / close buttons: whatever the window reports as outside its title bar area.
    paddingRight: 'calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, calc(100vw - 138px)))',
    paddingLeft: tokens.spacingHorizontalXS,
    gap: tokens.spacingHorizontalXS,
    userSelect: 'none',
    backgroundColor: surfaces.titleBar
  },
  menu: { alignSelf: 'center', flexShrink: 0 },
  create: { alignSelf: 'center', flexShrink: 0, marginLeft: tokens.spacingHorizontalXS },
  tabs: {
    display: 'flex',
    alignItems: 'flex-end',
    minWidth: 0,
    height: '100%',
    gap: '2px',
    overflow: 'hidden'
  },
  tab: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    boxSizing: 'border-box',
    height: `${layout.titleBarHeight - 4}px`,
    minWidth: '40px',
    maxWidth: '220px',
    flexShrink: 1,
    padding: `0 ${tokens.spacingHorizontalXS} 0 ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: `${tokens.borderRadiusLarge} ${tokens.borderRadiusLarge} 0 0`,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    cursor: 'default',
    ':hover': { backgroundColor: surfaces.hover }
  },
  homeTab: { flexShrink: 0, padding: `0 ${tokens.spacingHorizontalM}` },
  active: {
    backgroundColor: surfaces.activeTab,
    color: tokens.colorNeutralForeground1,
    ':hover': { backgroundColor: surfaces.activeTab }
  },
  dragOver: { boxShadow: `inset 2px 0 0 ${tokens.colorBrandStroke1}` },
  title: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' },
  iconButton: {
    display: 'grid',
    placeItems: 'center',
    width: '22px',
    height: '22px',
    flexShrink: 0,
    border: 'none',
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: 'transparent',
    color: 'inherit',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.pressed }
  },
  starred: { color: tokens.colorPaletteMarigoldForeground2 }
})

/** The favourite star of a document tab: stored as a pinned recent file. */
function StarButton({ path }: { path: string }): React.JSX.Element | null {
  const styles = useStyles()
  const pinned = useWorkspace((s) => s.recents.find((recent) => recent.path === path)?.pinned ?? false)
  const setRecents = useWorkspace((s) => s.setRecents)
  if (!path) return null
  return (
    <Tooltip content={pinned ? 'Remove from favourites' : 'Add to favourites'} relationship="label">
      <button
        className={mergeClasses(styles.iconButton, pinned && styles.starred)}
        aria-label={pinned ? 'Remove from favourites' : 'Add to favourites'}
        aria-pressed={pinned}
        onClick={async (event) => {
          event.stopPropagation()
          setRecents(await window.api.pinRecent(path, !pinned))
        }}
      >
        {pinned ? <Star16Filled /> : <Star16Regular />}
      </button>
    </Tooltip>
  )
}

function TabButton({ tab, dragging }: { tab: Tab; dragging: ReturnType<typeof useDrag> }): React.JSX.Element {
  const styles = useStyles()
  const activeTabId = useWorkspace((s) => s.activeTabId)
  const setActiveTab = useWorkspace((s) => s.setActiveTab)
  const path = useWorkspace((s) => s.documents[tab.id]?.path ?? '')
  const isActive = tab.id === activeTabId
  const isHome = tab.kind === 'home'
  const dirty = useMarkup((s) => s.docs[tab.id]?.dirty ?? false)

  return (
    <div
      role="tab"
      aria-selected={isActive}
      tabIndex={0}
      title={isHome ? 'Home' : tab.title}
      aria-label={isHome ? 'Home' : undefined}
      className={mergeClasses(
        'no-drag',
        styles.tab,
        isHome && styles.homeTab,
        isActive && styles.active,
        dragging.overId === tab.id && dragging.dragId !== tab.id && styles.dragOver
      )}
      draggable={!isHome}
      onDragStart={() => dragging.start(tab.id)}
      onDragOver={(event) => {
        if (!isHome && dragging.dragId) {
          event.preventDefault()
          dragging.over(tab.id)
        }
      }}
      onDrop={(event) => {
        event.preventDefault()
        dragging.drop(tab.id)
      }}
      onDragEnd={dragging.end}
      onClick={() => setActiveTab(tab.id)}
      onAuxClick={(event) => {
        if (event.button === 1 && !isHome) void requestCloseTab(tab.id)
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setActiveTab(tab.id)
        } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === 'Home' || event.key === 'End') {
          // Arrow keys move between the tabs, as in any tab strip.
          const strip = [...(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(':scope > [role="tab"]') ?? [])]
          const at = strip.indexOf(event.currentTarget)
          const next =
            event.key === 'Home' ? 0 : event.key === 'End' ? strip.length - 1 : (at + (event.key === 'ArrowRight' ? 1 : -1) + strip.length) % strip.length
          event.preventDefault()
          strip[next]?.focus()
        }
      }}
    >
      {isHome && <Home20Regular />}
      {tab.kind === 'tools' && <AppsList20Regular />}
      {tab.kind === 'toolpage' && tab.toolId && <ToolIcon id={tab.toolId} />}
      {tab.kind === 'document' && <StarButton path={path} />}
      {!isHome && (
        <span className={styles.title}>
          {dirty ? '● ' : ''}
          {tab.title}
        </span>
      )}
      {!isHome && (
        <button
          className={styles.iconButton}
          aria-label={`Close ${tab.title}`}
          onClick={(event) => {
            event.stopPropagation()
            void requestCloseTab(tab.id)
          }}
        >
          <Dismiss12Regular />
        </button>
      )}
    </div>
  )
}

function useDrag() {
  const moveTab = useWorkspace((s) => s.moveTab)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  return {
    dragId,
    overId,
    start: (id: string) => setDragId(id),
    over: (id: string) => setOverId(id),
    drop: (id: string) => {
      if (dragId) moveTab(dragId, id)
      setDragId(null)
      setOverId(null)
    },
    end: () => {
      setDragId(null)
      setOverId(null)
    }
  }
}

/** One row at the top of the window: Menu, Home, the tabs, Create, and room for the window buttons. */
export function TitleBar(): React.JSX.Element {
  const styles = useStyles()
  const tabs = useWorkspace((s) => s.tabs)
  const dragging = useDrag()

  return (
    <header className={mergeClasses('drag-region', styles.bar)}>
      <div className={styles.menu}>
        <MainMenu />
      </div>
      <div className={styles.tabs} role="tablist" aria-label="Open documents">
        {tabs.map((tab) => (
          <TabButton key={tab.id} tab={tab} dragging={dragging} />
        ))}
      </div>
      <div className={styles.create}>
        <CreateButton />
      </div>
    </header>
  )
}
