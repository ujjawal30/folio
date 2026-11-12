import { useEffect, useRef, useState } from 'react'
import { Button, Input, makeStyles, mergeClasses, Spinner, Text, Toolbar, ToolbarButton, tokens, Tooltip } from '@fluentui/react-components'
import {
  ArrowDown20Regular,
  ArrowUp20Regular,
  BookmarkAdd20Regular,
  ChevronDown16Regular,
  ChevronRight16Regular,
  Delete20Regular,
  Dismiss20Regular,
  Edit20Regular,
  TextIndentDecrease20Regular,
  TextIndentIncrease20Regular
} from '@fluentui/react-icons'
import { getEngine } from '../engine/pdfiumEngine'
import type { OutlineItem } from '../engine/types'
import { changeOutline } from '../store/outline'
import { useWorkspace } from '../store/workspace'

const useStyles = makeStyles({
  panel: {
    width: '288px',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'color-mix(in srgb, var(--colorNeutralBackground1) 70%, transparent)',
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`
  },
  embedded: { width: '100%', flex: 1, minHeight: 0, borderRight: 'none', backgroundColor: 'transparent' },
  header: { padding: `${tokens.spacingHorizontalM} ${tokens.spacingHorizontalM} 0` },
  tools: { padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}`, flexWrap: 'wrap' },
  list: { flex: 1, overflowY: 'auto', padding: `0 ${tokens.spacingHorizontalS} ${tokens.spacingHorizontalM}` },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXXS,
    minHeight: '28px',
    paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover }
  },
  rowCurrent: { backgroundColor: tokens.colorSubtleBackgroundSelected },
  rowSelected: { outline: `1px solid ${tokens.colorBrandStroke1}`, outlineOffset: '-1px' },
  rowDead: { cursor: 'default', color: tokens.colorNeutralForeground3 },
  twisty: {
    width: '20px',
    height: '20px',
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    background: 'none',
    padding: 0,
    color: tokens.colorNeutralForeground2,
    cursor: 'pointer'
  },
  title: { flex: 1, minWidth: 0, overflowWrap: 'anywhere' },
  rename: { flex: 1, minWidth: 0 },
  page: { color: tokens.colorNeutralForeground3, flexShrink: 0 },
  empty: { padding: tokens.spacingHorizontalL, textAlign: 'center', color: tokens.colorNeutralForeground3 }
})

const idOf = (path: number[]): string => `/${path.join('/')}`

/** The entry a path leads to, if the tree still has one there. */
function entryAt(items: OutlineItem[], path: number[]): OutlineItem | undefined {
  let list = items
  let entry: OutlineItem | undefined
  for (const step of path) {
    entry = list[step]
    if (!entry) return undefined
    list = entry.children
  }
  return entry
}

interface RowsProps {
  items: OutlineItem[]
  path: number[]
  open: Set<string>
  selected: string | null
  renaming: string | null
  currentPage: number
  toggle(id: string): void
  choose(path: number[], item: OutlineItem): void
  startRename(path: number[]): void
  finishRename(path: number[], title: string | null): void
}

function Rows(props: RowsProps): React.JSX.Element {
  const { items, path, open, selected, renaming, currentPage, toggle, choose, startRename, finishRename } = props
  const styles = useStyles()
  return (
    <>
      {items.map((item, index) => {
        const here = [...path, index]
        const id = idOf(here)
        const expanded = open.has(id)
        const hasChildren = item.children.length > 0
        return (
          <div key={id}>
            <div
              role="treeitem"
              aria-level={here.length}
              aria-selected={selected === id}
              aria-expanded={hasChildren ? expanded : undefined}
              className={mergeClasses(
                styles.row,
                item.page === null && styles.rowDead,
                item.page === currentPage && styles.rowCurrent,
                selected === id && styles.rowSelected
              )}
              style={{ paddingLeft: path.length * 16 }}
              onClick={() => choose(here, item)}
              onDoubleClick={() => startRename(here)}
            >
              {hasChildren ? (
                <button
                  type="button"
                  className={styles.twisty}
                  aria-label={expanded ? 'Collapse' : 'Expand'}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggle(id)
                  }}
                >
                  {expanded ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
                </button>
              ) : (
                <span className={styles.twisty} />
              )}
              {renaming === id ? (
                <RenameBox initial={item.title} className={styles.rename} onDone={(title) => finishRename(here, title)} />
              ) : (
                <Text className={styles.title}>{item.title || '(untitled)'}</Text>
              )}
              {item.page !== null && renaming !== id && <Text className={styles.page}>{item.page + 1}</Text>}
            </div>
            {hasChildren && expanded && <Rows {...props} items={item.children} path={here} />}
          </div>
        )
      })}
    </>
  )
}

/** A box to retype a bookmark's title in: Enter keeps it, Escape leaves the title as it was. */
function RenameBox({ initial, className, onDone }: { initial: string; className: string; onDone(title: string | null): void }): React.JSX.Element {
  const finished = useRef(false)
  const done = (title: string | null): void => {
    if (finished.current) return
    finished.current = true
    onDone(title)
  }
  return (
    <Input
      className={className}
      size="small"
      autoFocus
      aria-label="Bookmark title"
      defaultValue={initial}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => done(event.currentTarget.value)}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') done(event.currentTarget.value)
        else if (event.key === 'Escape') done(null)
      }}
    />
  )
}

/** The document's bookmarks as a tree: choosing one goes to its page, and they can be added, renamed, moved and deleted. */
export function OutlinePanel({ tabId, embedded, onClose }: { tabId: string; embedded?: boolean; onClose?: () => void }): React.JSX.Element {
  const styles = useStyles()
  const engineId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const currentPage = useWorkspace((s) => s.views[tabId]?.currentPage ?? 0)
  const busy = useWorkspace((s) => s.views[tabId]?.busy ?? false)
  const scrollToPage = useWorkspace((s) => s.scrollToPage)
  const [items, setItems] = useState<OutlineItem[] | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<number[] | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const keepOpen = useRef<string[]>([])

  useEffect(() => {
    if (engineId === undefined) return
    let cancelled = false
    setItems(null)
    setFailed(false)
    getEngine()
      .getOutline(engineId)
      .then((outline) => {
        if (cancelled) return
        setItems(outline)
        // The top level starts open, so a typical table of contents is readable at once; entries just edited stay open.
        setOpen(new Set([...outline.map((_item, index) => `/${index}`), ...keepOpen.current]))
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [engineId])

  const toggle = (id: string): void =>
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const choose = (path: number[], item: OutlineItem): void => {
    setSelected(path)
    if (item.page !== null) scrollToPage(tabId, item.page)
  }

  const selectedEntry = items && selected ? entryAt(items, selected) : undefined
  const siblingsOfSelected = items && selected ? (selected.length === 1 ? items : entryAt(items, selected.slice(0, -1))?.children) : undefined

  /** Runs a change and, once it is made, selects the entry at `after` (or nothing). */
  const apply = async (label: string, edit: Parameters<typeof changeOutline>[2], after: number[] | null, expand: number[][] = []): Promise<void> => {
    keepOpen.current = expand.map(idOf)
    if (await changeOutline(tabId, label, edit)) setSelected(after)
  }

  const add = (): void => {
    const parent = selected ? selected.slice(0, -1) : []
    const siblings = parent.length === 0 ? items : items && entryAt(items, parent)?.children
    const created = [...parent, siblings?.length ?? 0]
    void apply('Add bookmark', { kind: 'add', parent, title: `Page ${currentPage + 1}`, page: currentPage }, created, [parent]).then(() => setRenaming(idOf(created)))
  }

  const move = (by: -1 | 1): void => {
    if (!selected) return
    const last = selected[selected.length - 1]
    void apply('Move bookmark', { kind: 'move', path: selected, by }, [...selected.slice(0, -1), last + by])
  }

  const indent = (): void => {
    if (!selected || !items) return
    const last = selected[selected.length - 1]
    if (last === 0) return
    const above = [...selected.slice(0, -1), last - 1]
    const count = entryAt(items, above)?.children.length ?? 0
    void apply('Indent bookmark', { kind: 'indent', path: selected }, [...above, count], [above])
  }

  const outdent = (): void => {
    if (!selected || selected.length < 2) return
    const parent = selected.slice(0, -1)
    void apply('Outdent bookmark', { kind: 'outdent', path: selected }, [...parent.slice(0, -1), parent[parent.length - 1] + 1])
  }

  const remove = (): void => {
    if (!selected) return
    void apply('Delete bookmark', { kind: 'delete', path: selected }, null)
  }

  const finishRename = (path: number[], title: string | null): void => {
    setRenaming(null)
    const entry = items && entryAt(items, path)
    if (title === null || !entry || title.trim() === '' || title === entry.title) return
    void apply('Rename bookmark', { kind: 'rename', path, title: title.trim() }, path)
  }

  const last = selected ? selected[selected.length - 1] : -1
  const hasSelection = selectedEntry !== undefined
  const tool = (label: string, icon: React.ReactElement, enabled: boolean, run: () => void): React.JSX.Element => (
    <Tooltip content={label} relationship="label">
      <ToolbarButton icon={icon} disabled={!enabled || busy} onMouseDown={(event) => event.preventDefault()} onClick={run} />
    </Tooltip>
  )

  return (
    <aside className={mergeClasses(styles.panel, embedded && styles.embedded)} aria-label="Bookmarks">
      <div className={styles.header} style={onClose ? { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS } : undefined}>
        {onClose && <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} aria-label="Close Bookmarks" onClick={onClose} />}
        <Text weight="semibold" size={onClose ? 400 : undefined}>
          Bookmarks
        </Text>
      </div>
      <Toolbar className={styles.tools} size="small" aria-label="Bookmark tools">
        {tool(selected ? 'Add a bookmark for this page, beside the selected one' : 'Add a bookmark for this page', <BookmarkAdd20Regular />, items !== null, add)}
        {tool('Rename', <Edit20Regular />, hasSelection, () => selected && setRenaming(idOf(selected)))}
        {tool('Move up', <ArrowUp20Regular />, hasSelection && last > 0, () => move(-1))}
        {tool('Move down', <ArrowDown20Regular />, hasSelection && !!siblingsOfSelected && last < siblingsOfSelected.length - 1, () => move(1))}
        {tool('Make a sub-bookmark of the one above', <TextIndentIncrease20Regular />, hasSelection && last > 0, indent)}
        {tool('Move out of its parent', <TextIndentDecrease20Regular />, hasSelection && !!selected && selected.length > 1, outdent)}
        {tool('Delete', <Delete20Regular />, hasSelection, remove)}
      </Toolbar>
      <div className={styles.list} role="tree">
        {failed ? (
          <div className={styles.empty}>The bookmarks could not be read.</div>
        ) : items === null ? (
          <div className={styles.empty}>
            <Spinner size="tiny" />
          </div>
        ) : items.length === 0 ? (
          <div className={styles.empty}>This document has no bookmarks. Use the first button to add one for the page you are on.</div>
        ) : (
          <Rows
            items={items}
            path={[]}
            open={open}
            selected={selected ? idOf(selected) : null}
            renaming={renaming}
            currentPage={currentPage}
            toggle={toggle}
            choose={choose}
            startRename={(path) => {
              setSelected(path)
              setRenaming(idOf(path))
            }}
            finishRename={finishRename}
          />
        )}
      </div>
    </aside>
  )
}
