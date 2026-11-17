import { activate } from '../shell/keys'
import { useMemo, useState } from 'react'
import {
  Button,
  Checkbox,
  Input,
  makeStyles,
  mergeClasses,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Text,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import {
  Apps20Regular,
  ArrowExport20Regular,
  Clock20Regular,
  CommentMultiple20Regular,
  DocumentAdd20Regular,
  DocumentCheckmark20Regular,
  Edit20Regular,
  FolderOpen20Regular,
  Grid20Regular,
  type FluentIcon,
  LockClosed16Filled,
  MoreHorizontal20Regular,
  Navigation20Regular,
  Search20Regular,
  ShieldLock20Regular,
  Signature20Regular,
  Star20Filled,
  Star20Regular,
  TextBulletListLtr20Regular
} from '@fluentui/react-icons'
import type { RecentFile } from '@shared/ipc'
import { TOOL_CATEGORIES, toolById, type ToolCategory } from '@shared/tools'
import { ToolIcon } from '../tools/toolIcons'
import { AllToolsPage } from '../tools/AllToolsPage'
import { openFileDialog, openPaths, startTool } from '../store/actions'
import { useQuickActions } from '../store/quickActions'
import { useWorkspace, type HomeSection } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import appLogo from '@assets/folio.targetsize-24.png'
import pdfDocIcon64 from '@assets/pdf-doc.targetsize-64.png'
import pdfDocIcon20 from '@assets/pdf-doc.targetsize-20.png'

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: surfaces.canvas },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalL,
    flexShrink: 0,
    height: '56px',
    padding: `0 ${tokens.spacingHorizontalXXL}`,
    backgroundColor: surfaces.command,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  welcome: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, color: tokens.colorPaletteRedForeground1 },
  search: { width: '280px' },
  body: { display: 'flex', flex: 1, minHeight: 0 },
  nav: {
    width: '240px',
    flexShrink: 0,
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    overflowX: 'hidden',
    overflowY: 'auto',
    transitionProperty: 'width',
    transitionDuration: tokens.durationNormal
  },
  navCollapsed: { width: '56px' },
  navItemCollapsed: { justifyContent: 'center', paddingLeft: 0, paddingRight: 0 },
  // A Windows 11 navigation item: 36px high, icon then label, and a short accent pill at the left edge when it is the current one.
  navItem: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flexShrink: 0,
    width: '100%',
    height: '36px',
    boxSizing: 'border-box',
    padding: `0 ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    textAlign: 'left',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed },
    '::before': {
      content: '""',
      position: 'absolute',
      left: 0,
      top: '10px',
      width: '3px',
      height: '16px',
      borderRadius: '2px',
      backgroundColor: tokens.colorCompoundBrandBackground,
      transform: 'scaleY(0)',
      transitionProperty: 'transform',
      transitionDuration: tokens.durationFast,
      transitionTimingFunction: tokens.curveEasyEase
    },
    '& svg': { flexShrink: 0 }
  },
  navActive: { backgroundColor: surfaces.selected, '::before': { transform: 'scaleY(1)' } },
  navToggle: { width: '40px', minWidth: '40px', height: '36px', marginBottom: tokens.spacingVerticalXS, flexShrink: 0 },
  navLabel: { overflow: 'hidden', textOverflow: 'ellipsis' },
  navHeading: { display: 'block', padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalXS}`, color: tokens.colorNeutralForeground3 },
  navDivider: { height: '1px', margin: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`, backgroundColor: surfaces.stroke, flexShrink: 0 },
  main: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto', padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalL} ${tokens.spacingHorizontalL}` },
  quick: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    marginBottom: tokens.spacingVerticalXL,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`
  },
  quickAction: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  quickIcon: { display: 'grid', placeItems: 'center', width: '28px', height: '28px', borderRadius: tokens.borderRadiusMedium, '& svg': { width: '20px', height: '20px' } },
  spacer: { flex: 1 },
  sectionHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: tokens.spacingVerticalS },
  controls: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalM, minHeight: '32px' },
  sortLabel: { color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: tokens.spacingHorizontalL },
  card: {
    position: 'relative',
    cursor: 'pointer',
    borderRadius: tokens.borderRadiusLarge,
    ':hover .home-card-extras': { opacity: 1 }
  },
  thumb: {
    position: 'relative',
    display: 'grid',
    placeItems: 'center',
    height: '170px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`,
    color: tokens.colorNeutralForeground3,
    overflow: 'hidden'
  },
  thumbSelected: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '-1px' },
  thumbImg: { maxWidth: 'calc(100% - 24px)', maxHeight: '146px', objectFit: 'contain', boxShadow: tokens.shadow4 },
  // The padlock on a file that needs a password: a round chip on the corner of its tile, a plain icon in the list.
  lockBadge: {
    position: 'absolute',
    right: '8px',
    bottom: '8px',
    display: 'grid',
    placeItems: 'center',
    width: '24px',
    height: '24px',
    borderRadius: '50%',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: tokens.shadow4,
    color: tokens.colorNeutralForeground2
  },
  lockInline: { display: 'inline-grid', placeItems: 'center', flexShrink: 0, color: tokens.colorNeutralForeground3 },
  extra: { position: 'absolute', top: '4px', opacity: 0, transition: 'opacity 100ms', backgroundColor: 'transparent' },
  extraOn: { opacity: 1 },
  cardCheck: { left: '4px' },
  cardStar: { right: '4px' },
  name: { display: 'block', marginTop: tokens.spacingVerticalS, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  meta: { color: tokens.colorNeutralForeground3 },
  list: { display: 'flex', flexDirection: 'column' },
  listHead: {
    display: 'grid',
    gridTemplateColumns: '32px minmax(0, 3fr) minmax(0, 2fr) 140px 90px 36px',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `0 ${tokens.spacingHorizontalS}`,
    color: tokens.colorNeutralForeground3,
    borderBottom: `1px solid ${surfaces.stroke}`,
    minHeight: '32px'
  },
  row: {
    display: 'grid',
    gridTemplateColumns: '32px minmax(0, 3fr) minmax(0, 2fr) 140px 90px 36px',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `0 ${tokens.spacingHorizontalS}`,
    minHeight: '44px',
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  rowSelected: { backgroundColor: surfaces.selected },
  cell: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  nameCell: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, minWidth: 0, color: tokens.colorPaletteRedForeground1 },
  empty: {
    padding: tokens.spacingVerticalXXL,
    borderRadius: tokens.borderRadiusLarge,
    border: `1px dashed ${tokens.colorNeutralStroke1}`,
    textAlign: 'center',
    color: tokens.colorNeutralForeground3
  },
  footer: {
    flexShrink: 0,
    display: 'flex',
    justifyContent: 'flex-end',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalXXL}`,
    borderTop: `1px solid ${surfaces.stroke}`,
    backgroundColor: surfaces.command
  }
})

const time = (timestamp: number): string => new Date(timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** "Today, 1:43 PM", "Yesterday, 1:43 PM", or the date for anything older. */
export function formatOpened(timestamp: number): string {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const days = Math.round((startOfToday - new Date(timestamp).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days <= 0) return `Today, ${time(timestamp)}`
  if (days === 1) return `Yesterday, ${time(timestamp)}`
  const sameYear = new Date(timestamp).getFullYear() === new Date().getFullYear()
  return new Date(timestamp).toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatSize(bytes: number | undefined): string {
  if (bytes === undefined) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const folderOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')))

type ViewMode = 'grid' | 'list'

const CATEGORY_ICONS: Record<ToolCategory, FluentIcon> = {
  edit: Edit20Regular,
  convert: ArrowExport20Regular,
  create: DocumentAdd20Regular,
  esign: Signature20Regular,
  protect: ShieldLock20Regular,
  review: CommentMultiple20Regular,
  prepare: DocumentCheckmark20Regular
}

function loadNavCollapsed(): boolean {
  try {
    return localStorage.getItem('folio.home-nav') === 'collapsed'
  } catch {
    return false
  }
}

function loadViewMode(): ViewMode {
  try {
    return localStorage.getItem('folio.home-view') === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

export function HomePage(): React.JSX.Element {
  const styles = useStyles()
  const recents = useWorkspace((s) => s.recents)
  const setRecents = useWorkspace((s) => s.setRecents)
  const section = useWorkspace((s) => s.homeSection)
  const setSection = useWorkspace((s) => s.setHomeSection)
  const quickIds = useQuickActions((s) => s.ids)
  const resetQuick = useQuickActions((s) => s.reset)
  const [mode, setMode] = useState<ViewMode>(loadViewMode)
  const [query, setQuery] = useState('')
  const [toolQuery, setToolQuery] = useState('')
  const [navCollapsed, setNavCollapsed] = useState(loadNavCollapsed)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const inTools = section === 'tools' || section.startsWith('tools:')
  const category = section.startsWith('tools:') ? (section.slice('tools:'.length) as ToolCategory) : undefined
  const toolsTitle = category ? (TOOL_CATEGORIES.find((group) => group.id === category)?.title ?? 'Tools') : 'All tools'

  const toggleNav = (): void => {
    setNavCollapsed((current) => {
      try {
        localStorage.setItem('folio.home-nav', current ? 'expanded' : 'collapsed')
      } catch {
        // Not remembered.
      }
      return !current
    })
  }

  /** One item of the navigation pane: icon, label, and the accent pill while it is the current section. */
  const navItem = (target: HomeSection | null, label: string, Icon: FluentIcon, onClick?: () => void): React.JSX.Element => {
    const active = target !== null && section === target
    const item = (
      <button
        key={label}
        type="button"
        className={mergeClasses(styles.navItem, navCollapsed && styles.navItemCollapsed, active && styles.navActive)}
        aria-current={active ? 'page' : undefined}
        aria-label={navCollapsed ? label : undefined}
        onClick={onClick ?? (() => target && setSection(target))}
      >
        <Icon />
        {!navCollapsed && <span className={styles.navLabel}>{label}</span>}
      </button>
    )
    return navCollapsed ? (
      <Tooltip key={label} content={label} relationship="label" positioning="after">
        {item}
      </Tooltip>
    ) : (
      item
    )
  }

  const chooseMode = (next: ViewMode): void => {
    setMode(next)
    try {
      localStorage.setItem('folio.home-view', next)
    } catch {
      // Not remembered.
    }
  }

  const needle = query.trim().toLowerCase()
  const shown = useMemo(
    () =>
      [...recents]
        .filter((recent) => (section === 'starred' ? recent.pinned : true))
        .filter((recent) => needle === '' || recent.name.toLowerCase().includes(needle))
        .sort((a, b) => b.openedAt - a.openedAt),
    [recents, section, needle]
  )
  const chosen = shown.filter((recent) => selected.has(recent.path))
  const allChosen = shown.length > 0 && chosen.length === shown.length

  const toggle = (path: string, on: boolean): void =>
    setSelected((current) => {
      const next = new Set(current)
      if (on) next.add(path)
      else next.delete(path)
      return next
    })

  const star = async (recent: RecentFile): Promise<void> => setRecents(await window.api.pinRecent(recent.path, !recent.pinned))
  const removeChosen = async (): Promise<void> => {
    let latest = recents
    for (const recent of chosen) latest = await window.api.removeRecent(recent.path)
    setRecents(latest)
    setSelected(new Set())
  }

  const quickTools = quickIds.map((id) => toolById(id)).filter((tool) => !!tool)

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.welcome}>
          <img src={appLogo} alt="Folio" width={24} height={24} style={{ display: 'block', objectFit: 'contain' }} />
          <Text size={500} style={{ color: tokens.colorNeutralForeground1 }}>
            Welcome to Folio
          </Text>
        </div>
        <Input
          className={styles.search}
          contentBefore={<Search20Regular />}
          placeholder={inTools ? 'Find any tool' : 'Search recent files'}
          aria-label={inTools ? 'Find any tool' : 'Search recent files'}
          value={inTools ? toolQuery : query}
          onChange={(_event, data) => (inTools ? setToolQuery(data.value) : setQuery(data.value))}
        />
      </div>

      <div className={styles.body}>
        <nav className={mergeClasses(styles.nav, navCollapsed && styles.navCollapsed)} aria-label="Home">
          <Tooltip content={navCollapsed ? 'Expand navigation' : 'Collapse navigation'} relationship="label" positioning="after">
            <Button
              className={styles.navToggle}
              appearance="subtle"
              icon={<Navigation20Regular />}
              aria-expanded={!navCollapsed}
              aria-label={navCollapsed ? 'Expand navigation' : 'Collapse navigation'}
              onClick={toggleNav}
            />
          </Tooltip>
          {navItem('recent', 'Recent', Clock20Regular)}
          {navItem('starred', 'Starred', Star20Regular)}
          {navCollapsed ? (
            <div className={styles.navDivider} role="separator" />
          ) : (
            <Text className={styles.navHeading} weight="semibold" size={200}>
              Tools
            </Text>
          )}
          {navItem('tools', 'All tools', Apps20Regular)}
          {TOOL_CATEGORIES.map((group) => navItem(`tools:${group.id}`, group.title, CATEGORY_ICONS[group.id]))}
          {navCollapsed ? (
            <div className={styles.navDivider} role="separator" />
          ) : (
            <Text className={styles.navHeading} weight="semibold" size={200}>
              Other file storage
            </Text>
          )}
          {navItem(null, 'Your computer', FolderOpen20Regular, () => void openFileDialog())}
        </nav>

        <div className={styles.main}>
          <div className={styles.scroll}>
            {inTools ? (
              <>
                <div className={styles.sectionHeader} style={{ marginBottom: tokens.spacingVerticalXL }}>
                  <Text as="h2" size={600} style={{ margin: 0 }}>
                    {toolQuery.trim() ? 'Search results' : toolsTitle}
                  </Text>
                </div>
                <AllToolsPage category={category} query={toolQuery} />
              </>
            ) : (
              <>
            <div className={styles.quick} role="group" aria-label="Quick actions">
              {quickTools.map((tool) => (
                <button key={tool.id} className={styles.quickAction} onClick={() => void startTool(tool.id)}>
                  <span className={styles.quickIcon} style={{ color: tool.accent, backgroundColor: `color-mix(in srgb, ${tool.accent} 14%, transparent)` }}>
                    <ToolIcon id={tool.id} />
                  </span>
                  {tool.title}
                </button>
              ))}
              <div className={styles.spacer} />
              <Button appearance="transparent" icon={<Apps20Regular />} onClick={() => setSection('tools')}>
                See all tools
              </Button>
              <Menu>
                <MenuTrigger disableButtonEnhancement>
                  <Button appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="More quick action options" />
                </MenuTrigger>
                <MenuPopover>
                  <MenuList>
                    <MenuItem icon={<FolderOpen20Regular />} onClick={() => void openFileDialog()}>
                      Open a file…
                    </MenuItem>
                    <MenuItem onClick={resetQuick}>Reset quick actions</MenuItem>
                  </MenuList>
                </MenuPopover>
              </Menu>
            </div>

            <div className={styles.sectionHeader}>
              <Text as="h2" size={600} style={{ margin: 0 }}>
                {section === 'recent' ? 'Recent' : 'Starred'}
              </Text>
              <div style={{ display: 'flex', gap: tokens.spacingHorizontalXS }}>
                <Tooltip content="List view" relationship="label">
                  <Button appearance={mode === 'list' ? 'primary' : 'subtle'} icon={<TextBulletListLtr20Regular />} aria-pressed={mode === 'list'} onClick={() => chooseMode('list')} />
                </Tooltip>
                <Tooltip content="Grid view" relationship="label">
                  <Button appearance={mode === 'grid' ? 'primary' : 'subtle'} icon={<Grid20Regular />} aria-pressed={mode === 'grid'} onClick={() => chooseMode('grid')} />
                </Tooltip>
              </div>
            </div>

            <div className={styles.controls}>
              <Checkbox
                aria-label="Select all"
                checked={allChosen ? true : chosen.length > 0 ? 'mixed' : false}
                onChange={(_event, data) => setSelected(data.checked ? new Set(shown.map((recent) => recent.path)) : new Set())}
              />
              <Text size={200} className={styles.sortLabel}>
                SORTED BY OPENED
              </Text>
              {chosen.length > 0 && (
                <>
                  <Text size={200}>{chosen.length} selected</Text>
                  <Button size="small" onClick={() => void removeChosen()}>
                    Remove from recent
                  </Button>
                </>
              )}
            </div>

            {shown.length === 0 ? (
              <div className={styles.empty}>
                {section === 'starred'
                  ? 'Star a file to keep it here. Starred files stay in Recent until you remove them.'
                  : needle
                    ? `No recent file matches “${query}”.`
                    : 'Files you open will show up here. You can also drag a PDF into this window.'}
              </div>
            ) : mode === 'grid' ? (
              <div className={styles.grid}>
                {shown.map((recent) => {
                  const isChosen = selected.has(recent.path)
                  return (
                    <div key={recent.path} className={styles.card} role="button" tabIndex={0} aria-label={`Open ${recent.name}${recent.locked ? ', password protected' : ''}`} onClick={() => void openPaths([recent.path])} onKeyDown={activate(() => void openPaths([recent.path]))} title={recent.path}>
                      <div className={mergeClasses(styles.thumb, isChosen && styles.thumbSelected)}>
                        {recent.thumbnail && !recent.locked ? <img className={styles.thumbImg} src={recent.thumbnail} alt="" /> : <img src={pdfDocIcon64} alt="" width={64} height={64} style={{ objectFit: 'contain' }} />}
                        {recent.locked && (
                          <span className={styles.lockBadge} role="img" aria-label="Password protected" title="Password protected">
                            <LockClosed16Filled />
                          </span>
                        )}
                        <span
                          className={mergeClasses('home-card-extras', styles.extra, styles.cardCheck, isChosen && styles.extraOn)}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Checkbox aria-label={`Select ${recent.name}`} checked={isChosen} onChange={(_event, data) => toggle(recent.path, !!data.checked)} />
                        </span>
                        <span
                          className={mergeClasses('home-card-extras', styles.extra, styles.cardStar, recent.pinned && styles.extraOn)}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Tooltip content={recent.pinned ? 'Remove from starred' : 'Add to starred'} relationship="label">
                            <Button
                              size="small"
                              appearance="transparent"
                              icon={recent.pinned ? <Star20Filled /> : <Star20Regular />}
                              aria-pressed={recent.pinned}
                              aria-label={recent.pinned ? 'Unstar' : 'Star'}
                              onClick={() => void star(recent)}
                            />
                          </Tooltip>
                        </span>
                      </div>
                      <Text className={styles.name} weight="semibold">
                        {recent.name}
                      </Text>
                      <Text size={200} className={styles.meta}>
                        PDF · {formatOpened(recent.openedAt)}
                      </Text>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className={styles.list} role="table" aria-label="Recent files">
                <div className={styles.listHead} role="row">
                  <span />
                  <Text size={200}>Name</Text>
                  <Text size={200}>Location</Text>
                  <Text size={200}>Opened</Text>
                  <Text size={200}>Size</Text>
                  <span />
                </div>
                {shown.map((recent) => {
                  const isChosen = selected.has(recent.path)
                  return (
                    <div
                      key={recent.path}
                      role="row"
                      tabIndex={0}
                      aria-label={`Open ${recent.name}${recent.locked ? ', password protected' : ''}`}
                      className={mergeClasses(styles.row, isChosen && styles.rowSelected)}
                      onClick={() => void openPaths([recent.path])}
                      onKeyDown={activate(() => void openPaths([recent.path]))}
                      title={recent.path}
                    >
                      <span onClick={(event) => event.stopPropagation()}>
                        <Checkbox aria-label={`Select ${recent.name}`} checked={isChosen} onChange={(_event, data) => toggle(recent.path, !!data.checked)} />
                      </span>
                      <span className={styles.nameCell}>
                        <img src={pdfDocIcon20} alt="" width={20} height={20} style={{ flexShrink: 0, objectFit: 'contain' }} />
                        <Text className={styles.cell} style={{ color: tokens.colorNeutralForeground1 }}>
                          {recent.name}
                        </Text>
                        {recent.locked && (
                          <span className={styles.lockInline} role="img" aria-label="Password protected" title="Password protected">
                            <LockClosed16Filled />
                          </span>
                        )}
                      </span>
                      <Text className={styles.cell} size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                        {folderOf(recent.path)}
                      </Text>
                      <Text className={styles.cell} size={200}>
                        {formatOpened(recent.openedAt)}
                      </Text>
                      <Text className={styles.cell} size={200}>
                        {formatSize(recent.size)}
                      </Text>
                      <span onClick={(event) => event.stopPropagation()}>
                        <Tooltip content={recent.pinned ? 'Remove from starred' : 'Add to starred'} relationship="label">
                          <Button
                            size="small"
                            appearance="transparent"
                            icon={recent.pinned ? <Star20Filled /> : <Star20Regular />}
                            aria-pressed={recent.pinned}
                            aria-label={recent.pinned ? 'Unstar' : 'Star'}
                            onClick={() => void star(recent)}
                          />
                        </Tooltip>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
              </>
            )}
          </div>
          {!inTools && (
            <div className={styles.footer}>
              <Button
                appearance="transparent"
                size="small"
                disabled={!recents.some((recent) => !recent.pinned)}
                title="Clears recent files except the ones you starred"
                onClick={async () => {
                  setRecents(await window.api.clearRecents())
                  setSelected(new Set())
                }}
              >
                Clear recent
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
