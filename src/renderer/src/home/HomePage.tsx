import { useMemo, useState } from 'react'
import {
  Button,
  Input,
  makeStyles,
  mergeClasses,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Tab,
  TabList,
  Text,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import {
  Add20Regular,
  Apps20Regular,
  ArrowDownload24Regular,
  ArrowRight16Regular,
  Dismiss16Regular,
  FolderOpen20Regular,
  Grid20Regular,
  MoreHorizontal20Regular,
  Search20Regular,
  Star20Filled,
  Star20Regular,
  TextBulletListLtr20Regular
} from '@fluentui/react-icons'
import type { RecentFile } from '@shared/ipc'
import { TOOL_CATEGORIES, toolById, visibleTools, type ToolCategory } from '@shared/tools'
import { ToolIcon } from '../tools/toolIcons'
import { AllToolsPage } from '../tools/AllToolsPage'
import { openFileDialog, openPaths, startTool } from '../store/actions'
import { useQuickActions } from '../store/quickActions'
import { openSettings } from '../store/preferences'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { Card, Chip, ChipGroup, EmptyState, Eyebrow, HeroBand, IconTile, PageColumn } from '../ui/index'
import appLogo from '@assets/folio.targetsize-256.png'
import { FileGrid, FileList, FileThumb, type FileActions } from './FileViews'
import { folderName, formatSize, formatSince, greeting, groupByDay } from './format'

const useStyles = makeStyles({
  scroller: { height: '100%', overflowY: 'auto', backgroundColor: surfaces.canvas },
  // A soft wash of the accent colour behind the greeting and the search box, fading into the canvas.
  brandRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalL },
  logo: { display: 'block', flexShrink: 0, width: '64px', height: '64px', objectFit: 'contain', filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.22))' },
  greeting: { display: 'block', margin: 0, fontWeight: tokens.fontWeightSemibold, letterSpacing: '-0.01em' },
  sub: { display: 'block', marginTop: tokens.spacingVerticalXS, color: tokens.colorNeutralForeground3 },
  searchRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, marginTop: tokens.spacingVerticalXL },
  search: {
    flex: 1,
    height: '48px',
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow4,
    fontSize: tokens.fontSizeBase400,
    '& input': { fontSize: tokens.fontSizeBase400 }
  },
  openButton: { height: '48px', paddingLeft: tokens.spacingHorizontalXL, paddingRight: tokens.spacingHorizontalXL, borderRadius: tokens.borderRadiusXLarge },
  body: { padding: `0 ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXXXL}` },
  // The "continue" card and the quick tasks side by side; one above the other when the window is narrow.
  top: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)',
    gap: tokens.spacingHorizontalL,
    marginBottom: tokens.spacingVerticalXXL,
    '@media (max-width: 900px)': { gridTemplateColumns: 'minmax(0, 1fr)' }
  },
  tasksCard: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  resume: {
    flex: 1,
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: tokens.spacingHorizontalXL,
    padding: tokens.spacingHorizontalXL,
    cursor: 'pointer',
    borderRadius: '12px',
    ':hover': { backgroundColor: surfaces.hover }
  },
  resumeMat: {
    flexShrink: 0,
    display: 'grid',
    placeItems: 'center',
    width: '148px',
    minHeight: '190px',
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground3,
    border: `1px solid ${surfaces.stroke}`,
    overflow: 'hidden'
  },
  resumePaper: { maxWidth: '124px', maxHeight: '166px' },
  resumeText: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
  resumeName: { margin: `${tokens.spacingVerticalXS} 0`, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', wordBreak: 'break-word' },
  resumeMeta: { color: tokens.colorNeutralForeground3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  resumeButtons: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, marginTop: 'auto', paddingTop: tokens.spacingVerticalL },
  // With nothing opened yet, the same slot invites a first file.
  welcomeCard: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalXXL,
    textAlign: 'center',
    borderRadius: '12px',
    border: `2px dashed ${tokens.colorNeutralStroke1}`,
    color: tokens.colorNeutralForeground2
  },
  tasksHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL} ${tokens.spacingVerticalXS}` },
  task: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    border: 'none',
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed }
  },
  taskText: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
  oneLine: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  taskDescription: { color: tokens.colorNeutralForeground3 },
  tasksFoot: { marginTop: 'auto', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalS}` },
  toolbar: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalL, marginBottom: tokens.spacingVerticalL },
  toolbarEnd: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  bulk: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalM, minHeight: '32px' },
  group: { marginBottom: tokens.spacingVerticalXXL },
  groupTitle: { display: 'block', marginBottom: tokens.spacingVerticalM, color: tokens.colorNeutralForeground3 },
  footer: { display: 'flex', justifyContent: 'center', marginTop: tokens.spacingVerticalL }
})

type Pivot = 'files' | 'starred' | 'tools'
type ViewMode = 'grid' | 'list'

function loadViewMode(): ViewMode {
  try {
    return localStorage.getItem('folio.home-view') === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

/** Home: one search box for files and tools, the file you were last in, a few quick jobs, then everything you have opened. */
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
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const pivot: Pivot = section === 'recent' ? 'files' : section === 'starred' ? 'starred' : 'tools'
  const category = section.startsWith('tools:') ? (section.slice('tools:'.length) as ToolCategory) : undefined
  const needle = query.trim().toLowerCase()

  const chooseMode = (next: ViewMode): void => {
    setMode(next)
    try {
      localStorage.setItem('folio.home-view', next)
    } catch {
      // Not remembered.
    }
  }

  const byOpened = useMemo(() => [...recents].sort((a, b) => b.openedAt - a.openedAt), [recents])
  const starred = useMemo(() => byOpened.filter((recent) => recent.pinned), [byOpened])
  const fileMatches = useMemo(() => (needle === '' ? [] : byOpened.filter((recent) => recent.name.toLowerCase().includes(needle))), [byOpened, needle])
  const toolMatches = useMemo(
    () => (needle === '' ? [] : visibleTools().filter((tool) => `${tool.title} ${tool.description}`.toLowerCase().includes(needle))),
    [needle]
  )
  const shown = pivot === 'starred' ? starred : byOpened
  const groups = useMemo(() => groupByDay(shown), [shown])
  const chosen = shown.filter((recent) => selected.has(recent.path))
  const last = byOpened[0]

  const openFile = (file: RecentFile): void => void openPaths([file.path])
  const star = async (file: RecentFile): Promise<void> => setRecents(await window.api.pinRecent(file.path, !file.pinned))
  /** Puts removed files back in the recent list (and starred again), for the Undo on the notice. */
  const restore = async (files: RecentFile[]): Promise<void> => {
    let latest = recents
    for (const file of [...files].reverse()) {
      latest = await window.api.addRecent(file.path)
      if (file.pinned) latest = await window.api.pinRecent(file.path, true)
    }
    setRecents(latest)
  }
  const removeOne = async (file: RecentFile): Promise<void> => {
    setRecents(await window.api.removeRecent(file.path))
    setSelected((current) => {
      const next = new Set(current)
      next.delete(file.path)
      return next
    })
    useWorkspace.getState().notify('info', `Removed ${file.name} from recent files.`, { label: 'Undo', run: () => void restore([file]) })
  }
  const removeChosen = async (): Promise<void> => {
    const removed = chosen
    let latest = recents
    for (const recent of removed) latest = await window.api.removeRecent(recent.path)
    setRecents(latest)
    setSelected(new Set())
    useWorkspace.getState().notify('info', `Removed ${removed.length} ${removed.length === 1 ? 'file' : 'files'} from recent files.`, { label: 'Undo', run: () => void restore(removed) })
  }

  const actions: FileActions = {
    selected,
    onSelect: (path, on) =>
      setSelected((current) => {
        const next = new Set(current)
        if (on) next.add(path)
        else next.delete(path)
        return next
      }),
    onOpen: openFile,
    onStar: (file) => void star(file),
    onRemove: (file) => void removeOne(file)
  }

  const quickTools = quickIds.map((id) => toolById(id)).filter((tool) => !!tool)

  /** Enter in the search box runs the first thing it found: a file before a tool. */
  const runFirstMatch = (): void => {
    if (fileMatches[0]) openFile(fileMatches[0])
    else if (toolMatches[0]) void startTool(toolMatches[0].id)
  }

  const showFiles = (files: RecentFile[], flat: boolean): React.JSX.Element =>
    mode === 'list' ? (
      <FileList files={files} actions={actions} />
    ) : flat ? (
      <FileGrid files={files} actions={actions} />
    ) : (
      <>
        {groupByDay(files).map((group) => (
          <section key={group.title} className={styles.group} aria-label={group.title}>
            <Text className={styles.groupTitle} size={200} weight="semibold">
              {group.title}
            </Text>
            <FileGrid files={group.files} actions={actions} />
          </section>
        ))}
      </>
    )

  const resume = last ? (
    <Card
      hero
      className={styles.resume}
      role="button"
      tabIndex={0}
      aria-label={`Continue with ${last.name}`}
      onClick={() => openFile(last)}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          openFile(last)
        }
      }}
    >
      <div className={styles.resumeMat}>
        <FileThumb file={last} className={styles.resumePaper} />
      </div>
      <div className={styles.resumeText}>
        <Eyebrow>Pick up where you left off</Eyebrow>
        <Text as="h2" size={600} weight="semibold" className={styles.resumeName}>
          {last.name}
        </Text>
        <Text size={200} className={styles.resumeMeta}>
          {formatSince(last.openedAt)}
        </Text>
        <Text size={200} className={styles.resumeMeta} title={last.path}>
          {folderName(last.path)}
          {last.size !== undefined ? ` · ${formatSize(last.size)}` : ''}
          {last.locked ? ' · Password protected' : ''}
        </Text>
        <div className={styles.resumeButtons} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <Button appearance="primary" icon={<ArrowRight16Regular />} iconPosition="after" onClick={() => openFile(last)}>
            Continue
          </Button>
          <Tooltip content={last.pinned ? `Unstar ${last.name}` : `Star ${last.name}`} relationship="label">
            <Button
              appearance="subtle"
              icon={last.pinned ? <Star20Filled /> : <Star20Regular />}
              aria-pressed={last.pinned}
              aria-label={last.pinned ? `Unstar ${last.name}` : `Star ${last.name}`}
              onClick={() => void star(last)}
            />
          </Tooltip>
        </div>
      </div>
    </Card>
  ) : (
    <Card hero className={styles.welcomeCard}>
      <IconTile round size={48}>
        <ArrowDownload24Regular />
      </IconTile>
      <Text as="h2" size={500} weight="semibold" style={{ margin: 0 }}>
        Drop a PDF anywhere in this window
      </Text>
      <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
        Files you open will show up here, with a preview of the first page.
      </Text>
      <div style={{ display: 'flex', gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalS }}>
        <Button appearance="primary" icon={<FolderOpen20Regular />} onClick={() => void openFileDialog()}>
          Open file…
        </Button>
        <Button icon={<Add20Regular />} onClick={() => void startTool('create-pdf')}>
          New PDF
        </Button>
      </div>
    </Card>
  )

  const tasks = (
    <Card hero className={styles.tasksCard} role="group" aria-label="Quick tasks">
      <div className={styles.tasksHead}>
        <Eyebrow>Quick tasks</Eyebrow>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button size="small" appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="More quick task options" />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem icon={<FolderOpen20Regular />} onClick={() => void openFileDialog()}>
                Open file…
              </MenuItem>
              <MenuItem onClick={() => openSettings('tools')}>Choose quick tasks…</MenuItem>
              <MenuItem onClick={resetQuick}>Restore default quick tasks</MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
      {quickTools.map((tool) => (
        <button key={tool.id} type="button" className={styles.task} onClick={() => void startTool(tool.id)}>
          <IconTile color={tool.accent}>
            <ToolIcon id={tool.id} />
          </IconTile>
          <span className={styles.taskText}>
            <Text weight="semibold" className={styles.oneLine}>
              {tool.title}
            </Text>
            <Text size={200} className={mergeClasses(styles.oneLine, styles.taskDescription)}>
              {tool.description}
            </Text>
          </span>
        </button>
      ))}
      <div className={styles.tasksFoot}>
        <Button appearance="transparent" icon={<Apps20Regular />} onClick={() => setSection('tools')}>
          Browse all tools
        </Button>
      </div>
    </Card>
  )

  return (
    <div className={styles.scroller}>
      <HeroBand>
          <div className={styles.brandRow}>
            <img className={styles.logo} src={appLogo} alt="Folio" width={64} height={64} />
            <div>
              <Text as="h1" size={800} className={styles.greeting}>
                {greeting()}
              </Text>
              <Text size={400} className={styles.sub}>
                {last ? 'Jump back in, or start something new.' : 'Open a PDF, or start something new.'}
              </Text>
            </div>
          </div>
          <div className={styles.searchRow}>
            <Input
              className={styles.search}
              size="large"
              appearance="outline"
              contentBefore={<Search20Regular />}
              contentAfter={
                query ? (
                  <Button appearance="transparent" size="small" icon={<Dismiss16Regular />} aria-label="Clear search" onClick={() => setQuery('')} />
                ) : undefined
              }
              placeholder="Search your files and tools"
              aria-label="Search your files and tools"
              value={query}
              onChange={(_event, data) => setQuery(data.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') runFirstMatch()
                else if (event.key === 'Escape') setQuery('')
              }}
            />
            <Button className={styles.openButton} appearance="primary" size="large" icon={<FolderOpen20Regular />} onClick={() => void openFileDialog()}>
              Open file
            </Button>
          </div>
      </HeroBand>

      <div className={styles.body}>
        <PageColumn>
          {needle !== '' ? (
            <>
              {fileMatches.length === 0 && toolMatches.length === 0 && <EmptyState title={`Nothing matches “${query}”`} description="Try a file name, or a job like “sign” or “compress”." />}
              {fileMatches.length > 0 && (
                <section className={styles.group} aria-label="Files">
                  <Text className={styles.groupTitle} size={200} weight="semibold">
                    Files · {fileMatches.length}
                  </Text>
                  <FileGrid files={fileMatches} actions={actions} />
                </section>
              )}
              {toolMatches.length > 0 && (
                <section className={styles.group} aria-label="Tools">
                  <Text className={styles.groupTitle} size={200} weight="semibold">
                    Tools · {toolMatches.length}
                  </Text>
                  <AllToolsPage query={query} />
                </section>
              )}
            </>
          ) : (
            <>
              {pivot === 'files' && (
                <div className={styles.top}>
                  {resume}
                  {tasks}
                </div>
              )}

              <div className={styles.toolbar}>
                <TabList
                  selectedValue={pivot}
                  size="large"
                  onTabSelect={(_event, data) => {
                    setSelected(new Set())
                    if (data.value === 'files') setSection('recent')
                    else if (data.value === 'starred') setSection('starred')
                    else if (pivot !== 'tools') setSection('tools')
                  }}
                  aria-label="Home sections"
                >
                  <Tab value="files">Files</Tab>
                  <Tab value="starred">Starred{starred.length > 0 ? ` (${starred.length})` : ''}</Tab>
                  <Tab value="tools">Tools</Tab>
                </TabList>
                {pivot !== 'tools' && (
                  <div className={styles.toolbarEnd}>
                    <Tooltip content="Grid view" relationship="label">
                      <Button appearance={mode === 'grid' ? 'primary' : 'subtle'} icon={<Grid20Regular />} aria-pressed={mode === 'grid'} aria-label="Grid view" onClick={() => chooseMode('grid')} />
                    </Tooltip>
                    <Tooltip content="List view" relationship="label">
                      <Button appearance={mode === 'list' ? 'primary' : 'subtle'} icon={<TextBulletListLtr20Regular />} aria-pressed={mode === 'list'} aria-label="List view" onClick={() => chooseMode('list')} />
                    </Tooltip>
                  </div>
                )}
              </div>

              {pivot === 'tools' ? (
                <>
                  <div style={{ marginBottom: tokens.spacingVerticalXL }}>
                    <ChipGroup label="Tool groups">
                      <Chip selected={!category} onClick={() => setSection('tools')}>
                        All tools
                      </Chip>
                      {TOOL_CATEGORIES.map((group) => (
                        <Chip key={group.id} selected={category === group.id} onClick={() => setSection(`tools:${group.id}`)}>
                          {group.title}
                        </Chip>
                      ))}
                    </ChipGroup>
                  </div>
                  <AllToolsPage category={category} query="" />
                </>
              ) : (
                <>
                  {chosen.length > 0 && (
                    <div className={styles.bulk}>
                      <Text size={200}>{chosen.length} selected</Text>
                      <Button size="small" onClick={() => void removeChosen()}>
                        Remove from recent files
                      </Button>
                      <Button size="small" appearance="subtle" onClick={() => setSelected(new Set())}>
                        Clear selection
                      </Button>
                    </div>
                  )}
                  {shown.length === 0 ? (
                    // With no files at all, the welcome card above already says what to do.
                    pivot === 'starred' && (
                      <EmptyState title="No starred files yet" description="Star a file to keep it here. Starred files are never cleared from your recent files." />
                    )
                  ) : (
                    showFiles(shown, pivot === 'starred' || groups.length <= 1)
                  )}
                  {pivot === 'files' && recents.some((recent) => !recent.pinned) && (
                    <div className={styles.footer}>
                      <Button
                        appearance="transparent"
                        size="small"
                        title="Clear all recent files except starred ones"
                        onClick={async () => {
                          const cleared = recents.filter((recent) => !recent.pinned)
                          setRecents(await window.api.clearRecents())
                          setSelected(new Set())
                          useWorkspace.getState().notify('info', `Cleared ${cleared.length} recent ${cleared.length === 1 ? 'file' : 'files'}.`, { label: 'Undo', run: () => void restore(cleared) })
                        }}
                      >
                        Clear recent files
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </PageColumn>
      </div>
    </div>
  )
}
