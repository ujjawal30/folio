import {
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  tokens
} from '@fluentui/react-components'
import {
  Copy20Regular,
  CopyAdd20Regular,
  Dismiss12Regular,
  Dismiss20Regular,
  FolderOpen20Regular,
  LockClosed12Filled,
  Pin20Regular,
  Settings20Regular,
  PinOff20Regular,
  Star20Filled,
  Star20Regular
} from '@fluentui/react-icons'
import { requestCloseTab } from '../store/edits'
import { useMarkup } from '../store/markup'
import { closeOtherTabs, closeTabsToRight, copyTabPath, duplicateTab, revealTabFile, toggleTabStar } from '../store/tabs'
import { useWorkspace, type Tab } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { elevation, motion, radius } from '../theme/tokens'
import { ToolIcon } from '../tools/toolIcons'
import appLogo from '@assets/folio.targetsize-24.png'
import pdfDocIcon20 from '@assets/pdf-doc.targetsize-20.png'

export const TAB_HEIGHT = 32
export const HOME_TAB_WIDTH = 44
const PINNED_WIDTH = 40

const useStyles = makeStyles({
  tab: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    boxSizing: 'border-box',
    height: `${TAB_HEIGHT}px`,
    flex: '0 1 224px',
    minWidth: '56px',
    maxWidth: '240px',
    padding: '0 4px 0 10px',
    borderRadius: `${radius.control} ${radius.control} 0 0`,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    cursor: 'default',
    userSelect: 'none',
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    ':hover': { backgroundColor: surfaces.hover },
    ':hover .folio-tab-dot': { display: 'none' },
    ':hover .folio-tab-close': { display: 'grid' },
    ':focus-within .folio-tab-dot': { display: 'none' },
    ':focus-within .folio-tab-close': { display: 'grid' }
  },
  home: { flex: `0 0 ${HOME_TAB_WIDTH}px`, minWidth: `${HOME_TAB_WIDTH}px`, justifyContent: 'center', padding: 0, position: 'sticky', left: 0, zIndex: 2, backgroundColor: surfaces.titleBar },
  pinned: { flex: `0 0 ${PINNED_WIDTH}px`, minWidth: `${PINNED_WIDTH}px`, maxWidth: `${PINNED_WIDTH}px`, justifyContent: 'center', padding: 0 },
  active: {
    backgroundColor: surfaces.chrome,
    color: tokens.colorNeutralForeground1,
    boxShadow: elevation.card,
    ':hover': { backgroundColor: surfaces.chrome },
    '::before': {
      content: '""',
      position: 'absolute',
      top: 0,
      left: '8px',
      right: '8px',
      height: '2px',
      borderRadius: '0 0 2px 2px',
      backgroundColor: tokens.colorBrandBackground
    }
  },
  dropBefore: { boxShadow: `inset 2px 0 0 ${tokens.colorBrandStroke1}` },
  icon: { position: 'relative', display: 'inline-grid', placeItems: 'center', width: '16px', height: '16px', flexShrink: 0, '& svg': { width: '16px', height: '16px' } },
  lock: { position: 'absolute', right: '-5px', bottom: '-4px', display: 'grid', color: tokens.colorNeutralForeground2, '& svg': { width: '10px', height: '10px' } },
  title: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  slot: { position: 'relative', display: 'grid', placeItems: 'center', width: '22px', height: '22px', flexShrink: 0 },
  dot: { display: 'block', width: '8px', height: '8px', borderRadius: radius.pill, backgroundColor: tokens.colorBrandForeground1 },
  pinnedDot: { position: 'absolute', top: '4px', right: '4px', width: '7px', height: '7px', borderRadius: radius.pill, backgroundColor: tokens.colorBrandForeground1 },
  close: {
    display: 'none',
    placeItems: 'center',
    width: '22px',
    height: '22px',
    border: 'none',
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    color: 'inherit',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.pressed }
  },
  closeShown: { display: 'grid' }
})

/** The icon of a tab: the Folio logo for Home, the tool's icon for a tool page, a document icon (with a padlock if protected). */
function TabIcon({ tab, protectedFile }: { tab: Tab; protectedFile: boolean }): React.JSX.Element {
  const styles = useStyles()
  if (tab.kind === 'home') return <img src={appLogo} alt="" width={20} height={20} style={{ display: 'block', objectFit: 'contain' }} />
  return (
    <span className={styles.icon}>
      {tab.kind === 'settings' ? <Settings20Regular /> : tab.kind === 'toolpage' && tab.toolId ? <ToolIcon id={tab.toolId} /> : <img src={pdfDocIcon20} alt="" width={16} height={16} style={{ objectFit: 'contain' }} />}
      {protectedFile && (
        <span className={styles.lock} aria-hidden>
          <LockClosed12Filled />
        </span>
      )}
    </span>
  )
}

/**
 * One tab of the strip. The right-hand slot shows a dot while the document has unsaved changes and turns into the
 * close button when the pointer or focus is on the tab; a tab with nothing unsaved always shows the close button.
 * Pinned tabs show only their icon (and a small dot when unsaved).
 */
export function TabItem({
  tab,
  active,
  dropTarget,
  onActivate,
  dragProps,
  onArrow
}: {
  tab: Tab
  active: boolean
  dropTarget: boolean
  onActivate: () => void
  dragProps: React.HTMLAttributes<HTMLDivElement> & { draggable?: boolean }
  /** Move focus along the strip: Left and Right, Home and End. */
  onArrow: (key: string, from: HTMLElement) => void
}): React.JSX.Element {
  const styles = useStyles()
  const isHome = tab.kind === 'home'
  const dirty = useMarkup((s) => s.docs[tab.id]?.dirty ?? false)
  const info = useWorkspace((s) => s.documents[tab.id])
  const starred = useWorkspace((s) => (info?.path ? (s.recents.find((recent) => recent.path === info.path)?.pinned ?? false) : false))
  const pinTab = useWorkspace((s) => s.pinTab)
  const label = isHome ? 'Home' : tab.title
  const protectedFile = !!info?.security?.encrypted

  const tabElement = (
    <div
      role="tab"
      data-tab-id={tab.id}
      data-tab-kind={tab.kind}
      aria-selected={active}
      aria-label={isHome ? 'Home' : dirty ? `${tab.title}, unsaved changes` : undefined}
      tabIndex={active ? 0 : -1}
      title={isHome ? 'Home' : info?.path || tab.title}
      className={mergeClasses('no-drag', styles.tab, isHome && styles.home, tab.pinned && styles.pinned, active && styles.active, dropTarget && styles.dropBefore)}
      onClick={onActivate}
      onAuxClick={(event) => {
        if (event.button === 1 && !isHome) {
          event.preventDefault()
          void requestCloseTab(tab.id)
        }
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onActivate()
        } else if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) {
          event.preventDefault()
          onArrow(event.key, event.currentTarget)
        }
      }}
      {...(isHome ? {} : dragProps)}
    >
      <TabIcon tab={tab} protectedFile={protectedFile} />
      {!isHome && !tab.pinned && <span className={styles.title}>{label}</span>}
      {!isHome && tab.pinned && dirty && <span className={styles.pinnedDot} aria-hidden />}
      {!isHome && !tab.pinned && (
        <span className={styles.slot}>
          {dirty && <span className={mergeClasses('folio-tab-dot', styles.dot)} aria-hidden />}
          <button
            type="button"
            tabIndex={-1}
            className={mergeClasses('folio-tab-close', styles.close, !dirty && styles.closeShown)}
            aria-label={`Close ${tab.title}`}
            onClick={(event) => {
              event.stopPropagation()
              void requestCloseTab(tab.id)
            }}
          >
            <Dismiss12Regular />
          </button>
        </span>
      )}
    </div>
  )

  if (isHome) return tabElement
  const isDocument = tab.kind === 'document'
  return (
    <Menu openOnContext>
      <MenuTrigger disableButtonEnhancement>{tabElement}</MenuTrigger>
      <MenuPopover>
        <MenuList>
          <MenuItem icon={<Dismiss20Regular />} secondaryContent="Ctrl+W" onClick={() => void requestCloseTab(tab.id)}>
            Close
          </MenuItem>
          <MenuItem onClick={() => void closeOtherTabs(tab.id)}>Close other tabs</MenuItem>
          <MenuItem onClick={() => void closeTabsToRight(tab.id)}>Close tabs to the right</MenuItem>
          <MenuDivider />
          <MenuItem icon={tab.pinned ? <PinOff20Regular /> : <Pin20Regular />} onClick={() => pinTab(tab.id, !tab.pinned)}>
            {tab.pinned ? 'Unpin tab' : 'Pin tab'}
          </MenuItem>
          {isDocument && (
            <>
              <MenuItem icon={<CopyAdd20Regular />} onClick={() => void duplicateTab(tab.id)}>
                Duplicate as a copy
              </MenuItem>
              {info?.path && (
                <MenuItem icon={starred ? <Star20Filled /> : <Star20Regular />} onClick={() => void toggleTabStar(tab.id)}>
                  {starred ? 'Remove from starred' : 'Add to starred'}
                </MenuItem>
              )}
              {info?.path && (
                <>
                  <MenuDivider />
                  <MenuItem icon={<FolderOpen20Regular />} onClick={() => void revealTabFile(tab.id)}>
                    Show in folder
                  </MenuItem>
                  <MenuItem icon={<Copy20Regular />} onClick={() => void copyTabPath(tab.id)}>
                    Copy path
                  </MenuItem>
                </>
              )}
            </>
          )}
        </MenuList>
      </MenuPopover>
    </Menu>
  )
}
