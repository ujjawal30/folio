import { activate } from '../shell/keys'
import { useEffect, useMemo, useState } from 'react'
import {
  Button,
  Input,
  makeStyles,
  mergeClasses,
  Menu,
  MenuDivider,
  MenuItem,
  MenuItemCheckbox,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Spinner,
  Text,
  Textarea,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import { ChevronDown20Regular, ChevronRight20Regular, Comment20Regular, Delete20Regular, Filter20Regular, Highlight20Regular, MoreHorizontal20Regular, Pen20Regular, Search20Regular, Square20Regular, Tag20Regular, TextT20Regular } from '@fluentui/react-icons'
import { PdfAnnotationSubtype } from '@embedpdf/models'
import type { PdfAnnotationObject } from '../engine/types'
import { addAnnotation, changeAnnotation, deleteAnnotation, editAnnotation, selectAnnotation } from '../store/edits'
import { allAnnotations, loadAllMarkup, useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { PanelHeader } from '../ui'
import { surfaces } from '../theme/surfaces'
import { annotationLabel, noteAnnotation } from './annotationFactory'
import { colorOf, withContents } from './annotationStyle'
import { useToolStyles } from './markupTools'
import { CommentMultiple20Regular } from '@fluentui/react-icons'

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
  total: { color: tokens.colorNeutralForeground3, paddingRight: tokens.spacingHorizontalXS },
  header: { padding: tokens.spacingHorizontalM, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  list: { flex: 1, overflowY: 'auto', padding: `0 ${tokens.spacingHorizontalS} ${tokens.spacingHorizontalM}` },
  group: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalXS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  count: { marginLeft: 'auto', color: tokens.colorNeutralForeground3 },
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: tokens.spacingHorizontalS,
    marginBottom: tokens.spacingVerticalXS,
    borderRadius: tokens.borderRadiusMedium,
    borderLeft: '3px solid transparent',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover }
  },
  itemSelected: {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
    borderLeft: `3px solid ${tokens.colorBrandStroke1}`
  },
  top: { display: 'flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalS },
  avatar: {
    width: '32px',
    height: '32px',
    flexShrink: 0,
    display: 'grid',
    placeItems: 'center',
    borderRadius: '50%',
    backgroundColor: tokens.colorNeutralBackground5,
    color: tokens.colorNeutralForeground1,
    '& svg': { width: '18px', height: '18px' }
  },
  grow: { flex: 1, minWidth: 0 },
  muted: { color: tokens.colorNeutralForeground3 },
  contents: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontStyle: 'normal' },
  label: { fontStyle: 'italic' },
  actions: { display: 'flex', justifyContent: 'flex-end' },
  empty: { padding: tokens.spacingHorizontalL, textAlign: 'center', color: tokens.colorNeutralForeground3 }
})

function formatDate(date: Date | undefined): string {
  return date ? new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''
}

function iconFor(annotation: PdfAnnotationObject): React.ReactElement {
  switch (annotation.type) {
    case PdfAnnotationSubtype.HIGHLIGHT:
    case PdfAnnotationSubtype.UNDERLINE:
    case PdfAnnotationSubtype.STRIKEOUT:
    case PdfAnnotationSubtype.SQUIGGLY:
      return <Highlight20Regular />
    case PdfAnnotationSubtype.TEXT:
      return <Comment20Regular />
    case PdfAnnotationSubtype.FREETEXT:
      return <TextT20Regular />
    case PdfAnnotationSubtype.INK:
      return <Pen20Regular />
    case PdfAnnotationSubtype.STAMP:
      return <Tag20Regular />
    default:
      return <Square20Regular />
  }
}

export function CommentsPanel({ tabId, embedded, onClose }: { tabId: string; embedded?: boolean; onClose?: () => void }): React.JSX.Element {
  const styles = useStyles()
  const doc = useMarkup((s) => s.docs[tabId])
  const selectedId = doc?.selectedId ?? null
  const scrollToPage = useWorkspace((s) => s.scrollToPage)
  const patchView = useWorkspace((s) => s.patchView)
  const [filter, setFilter] = useState('')
  const [searching, setSearching] = useState(false)
  const [hiddenTypes, setHiddenTypes] = useState<string[]>([])
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())
  const [draft, setDraft] = useState('')

  useEffect(() => {
    void loadAllMarkup(tabId)
  }, [tabId])

  const everything = useMemo(() => allAnnotations(doc), [doc])
  const types = useMemo(() => [...new Set(everything.map(annotationLabel))].sort(), [everything])
  const items = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    return everything.filter(
      (a) =>
        !hiddenTypes.includes(annotationLabel(a)) &&
        (needle === '' ||
          (a.contents ?? '').toLowerCase().includes(needle) ||
          (a.author ?? '').toLowerCase().includes(needle) ||
          annotationLabel(a).toLowerCase().includes(needle))
    )
  }, [everything, filter, hiddenTypes])

  const byPage = useMemo(() => {
    const groups = new Map<number, PdfAnnotationObject[]>()
    for (const annotation of items) groups.set(annotation.pageIndex, [...(groups.get(annotation.pageIndex) ?? []), annotation])
    return [...groups].sort((a, b) => a[0] - b[0])
  }, [items])

  const open = (annotation: PdfAnnotationObject): void => {
    const view = useWorkspace.getState().views[tabId]
    if (view && view.mode === 'view') patchView(tabId, { mode: 'comment', tool: 'select' })
    selectAnnotation(tabId, annotation.id)
    scrollToPage(tabId, annotation.pageIndex, annotation.rect.origin.y)
  }

  // "Add a comment": a sticky note with this text on the page being read.
  const addDraft = async (): Promise<void> => {
    const text = draft.trim()
    if (text === '') return
    const page = useWorkspace.getState().views[tabId]?.currentPage ?? 0
    const style = useToolStyles.getState().styles.note
    // Notes added this way stack down the left margin instead of landing on top of each other.
    const stacked = everything.filter((a) => a.pageIndex === page && a.type === PdfAnnotationSubtype.TEXT).length
    const id = await addAnnotation(tabId, page, withContents(noteAnnotation(page, { x: 36, y: 36 + (stacked % 25) * 26 }, style), text))
    if (id) {
      setDraft('')
      selectAnnotation(tabId, id)
      editAnnotation(tabId, null)
    }
  }

  const toggleGroup = (page: number): void =>
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(page)) next.delete(page)
      else next.add(page)
      return next
    })

  return (
    <aside className={mergeClasses(styles.panel, embedded && styles.embedded)} aria-label="Comments">
      <PanelHeader
        title="Comments"
        icon={<CommentMultiple20Regular />}
        onClose={onClose}
        actions={
          <>
            <Text size={200} className={styles.total} aria-label={`${everything.length} ${everything.length === 1 ? 'comment' : 'comments'}`}>
              {everything.length}
            </Text>
        <Tooltip content="Search comments" relationship="label">
          <Button appearance={searching ? 'secondary' : 'subtle'} size="small" icon={<Search20Regular />} aria-pressed={searching} onClick={() => setSearching(!searching)} />
        </Tooltip>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="Filter comments" relationship="label">
              <Button appearance={hiddenTypes.length > 0 ? 'secondary' : 'subtle'} size="small" icon={<Filter20Regular />} aria-label="Filter comments" />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList
              checkedValues={{ show: types.filter((type) => !hiddenTypes.includes(type)) }}
              onCheckedValueChange={(_event, data) => setHiddenTypes(types.filter((type) => !data.checkedItems.includes(type)))}
            >
              {types.length === 0 && <MenuItem disabled>No comments to filter</MenuItem>}
              {types.map((type) => (
                <MenuItemCheckbox key={type} name="show" value={type}>
                  {type}
                </MenuItemCheckbox>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button appearance="subtle" size="small" icon={<MoreHorizontal20Regular />} aria-label="More comment options" />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => setCollapsed(new Set())}>Expand all pages</MenuItem>
              <MenuItem onClick={() => setCollapsed(new Set(byPage.map(([page]) => page)))}>Collapse all pages</MenuItem>
              <MenuDivider />
              <MenuItem disabled={hiddenTypes.length === 0} onClick={() => setHiddenTypes([])}>
                Show all types
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
          </>
        }
      />
      <div className={styles.header}>
        {searching && (
          <Input
            size="small"
            value={filter}
            placeholder="Search comments"
            contentBefore={<Search20Regular />}
            aria-label="Search comments"
            onChange={(_event, data) => setFilter(data.value)}
          />
        )}
        <Input
          value={draft}
          placeholder="Add a comment"
          aria-label="Add a comment"
          onChange={(_event, data) => setDraft(data.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void addDraft()
            }
          }}
        />
      </div>
      <div className={styles.list}>
        {!doc?.complete && <Spinner size="tiny" label="Reading comments…" style={{ padding: tokens.spacingHorizontalM }} />}
        {doc?.complete && items.length === 0 && (
          <div className={styles.empty}>{filter || hiddenTypes.length > 0 ? 'No comments match your search or filter.' : 'No comments yet. Type one above, or choose a markup tool from the toolbar.'}</div>
        )}
        {byPage.map(([page, group]) => (
          <section key={page}>
            <button type="button" className={styles.group} aria-expanded={!collapsed.has(page)} onClick={() => toggleGroup(page)}>
              {collapsed.has(page) ? <ChevronRight20Regular /> : <ChevronDown20Regular />}
              Page {page + 1}
              <span className={styles.count}>{group.length}</span>
            </button>
            {!collapsed.has(page) &&
              group.map((annotation) => (
                <CommentItem
                  key={annotation.id}
                  tabId={tabId}
                  annotation={annotation}
                  selected={annotation.id === selectedId}
                  onOpen={() => open(annotation)}
                  classes={styles}
                />
              ))}
          </section>
        ))}
      </div>
    </aside>
  )
}

interface CommentItemProps {
  tabId: string
  annotation: PdfAnnotationObject
  selected: boolean
  onOpen(): void
  classes: ReturnType<typeof useStyles>
}

function CommentItem({ tabId, annotation, selected, onOpen, classes }: CommentItemProps): React.JSX.Element {
  const [text, setText] = useState(annotation.contents ?? '')
  useEffect(() => setText(annotation.contents ?? ''), [annotation.contents, selected])
  const color = colorOf(annotation)

  return (
    <div className={mergeClasses(classes.item, selected && classes.itemSelected)} onClick={onOpen} onKeyDown={activate(onOpen)} tabIndex={0} role="button" aria-pressed={selected}>
      <div className={classes.top}>
        <span className={classes.avatar} style={color ? { color } : undefined}>
          {iconFor(annotation)}
        </span>
        <div className={classes.grow}>
          <Text weight="semibold" block>
            {annotation.author || annotationLabel(annotation)}
          </Text>
          <Text size={200} className={classes.muted} block>
            {formatDate(annotation.modified ?? annotation.created)}
          </Text>
        </div>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              size="small"
              icon={<MoreHorizontal20Regular />}
              aria-label="Comment options"
              onClick={(event) => event.stopPropagation()}
            />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={onOpen}>Go to comment</MenuItem>
              <MenuItem icon={<Delete20Regular />} onClick={() => void deleteAnnotation(tabId, annotation.pageIndex, annotation)}>
                Delete comment
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
      {!selected && (
        <Text size={300} className={mergeClasses(classes.contents, !annotation.contents && classes.label)}>
          {annotation.contents || annotationLabel(annotation)}
        </Text>
      )}
      {selected && (
        <>
          <Text size={200} className={classes.muted}>
            {annotationLabel(annotation)}
          </Text>
          <Textarea
            resize="vertical"
            rows={3}
            value={text}
            placeholder="Add a comment"
            aria-label="Comment text"
            onClick={(event) => event.stopPropagation()}
            onChange={(_event, data) => setText(data.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
          <div className={classes.actions}>
            <Button
              size="small"
              appearance="primary"
              disabled={text === (annotation.contents ?? '')}
              onClick={(event) => {
                event.stopPropagation()
                void changeAnnotation(tabId, annotation.pageIndex, withContents(annotation, text))
              }}
            >
              Save comment
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
