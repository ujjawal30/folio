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
  DocumentPdf20Regular,
  DocumentPdf24Filled,
  FolderOpen20Regular,
  Grid20Regular,
  MoreHorizontal20Regular,
  Search20Regular,
  Star20Filled,
  Star20Regular,
  TextBulletListLtr20Regular
} from '@fluentui/react-icons'
import type { RecentFile } from '@shared/ipc'
import { toolById } from '@shared/tools'
import { ToolIcon } from '../tools/toolIcons'
import { openFileDialog, openPaths, startTool } from '../store/actions'
import { useQuickActions } from '../store/quickActions'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import appLogo from '@assets/folio.targetsize-24.png'
import pdfDocIcon48 from '@assets/pdf-doc.targetsize-48.png'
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
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalM}`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  navActive: { backgroundColor: surfaces.selected, fontWeight: tokens.fontWeightSemibold },
  navHeading: { display: 'block', padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalXS}` },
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

type Section = 'recent' | 'starred'
type ViewMode = 'grid' | 'list'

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
  const openToolsTab = useWorkspace((s) => s.openToolsTab)
  const quickIds = useQuickActions((s) => s.ids)
  const resetQuick = useQuickActions((s) => s.reset)
  const [section, setSection] = useState<Section>('recent')
  const [mode, setMode] = useState<ViewMode>(loadViewMode)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())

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
          placeholder="Search recent files"
          aria-label="Search recent files"
          value={query}
          onChange={(_event, data) => setQuery(data.value)}
        />
      </div>

      <div className={styles.body}>
        <nav className={styles.nav} aria-label="Files">
          <button className={mergeClasses(styles.navItem, section === 'recent' && styles.navActive)} onClick={() => setSection('recent')}>
            Recent
          </button>
          <button className={mergeClasses(styles.navItem, section === 'starred' && styles.navActive)} onClick={() => setSection('starred')}>
            Starred
          </button>
          <Text className={styles.navHeading} weight="semibold">
            Other file storage
          </Text>
          <button className={styles.navItem} onClick={() => void openFileDialog()}>
            <FolderOpen20Regular />
            Your computer
          </button>
        </nav>

        <div className={styles.main}>
          <div className={styles.scroll}>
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
              <Button appearance="transparent" icon={<Apps20Regular />} onClick={() => openToolsTab()}>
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
                    <div key={recent.path} className={styles.card} role="button" tabIndex={0} aria-label={`Open ${recent.name}`} onClick={() => void openPaths([recent.path])} onKeyDown={activate(() => void openPaths([recent.path]))} title={recent.path}>
                      <div className={mergeClasses(styles.thumb, isChosen && styles.thumbSelected)}>
                        {recent.thumbnail ? <img className={styles.thumbImg} src={recent.thumbnail} alt="" /> : <img src={pdfDocIcon48} alt="" width={48} height={48} style={{ objectFit: 'contain' }} />}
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
                      aria-label={`Open ${recent.name}`}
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
          </div>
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
        </div>
      </div>
    </div>
  )
}
