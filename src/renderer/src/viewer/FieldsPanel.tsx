import { useEffect, useMemo, useState } from 'react'
import { Button, Input, makeStyles, mergeClasses, Menu, MenuDivider, MenuItem, MenuItemCheckbox, MenuList, MenuPopover, MenuTrigger, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  TextSortAscending20Regular,
  Button20Regular,
  CheckboxChecked20Regular,
  ChevronDown20Regular,
  ChevronRight20Regular,
  ChevronUpDown20Regular,
  DocumentOnePage20Regular,
  Dismiss20Regular,
  Filter20Regular,
  MoreHorizontal20Regular,
  RadioButton20Regular,
  Signature20Regular,
  TextBulletListSquare20Regular,
  TextField20Regular
} from '@fluentui/react-icons'
import { PDF_FORM_FIELD_TYPE } from '@embedpdf/models'
import type { PdfWidgetAnnoObject } from '../engine/types'
import { changeWidget, deleteWidget, selectWidget, useFormAuthor } from '../store/formauthor'
import { loadAllMarkup, useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
  header: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}` },
  grow: { flex: 1, minWidth: 0 },
  tree: { flex: 1, overflowY: 'auto', padding: `0 ${tokens.spacingHorizontalS} ${tokens.spacingVerticalM}` },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    minHeight: '30px',
    boxSizing: 'border-box',
    paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground1,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  rowOn: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1 },
  twist: { width: '20px', height: '20px', display: 'grid', placeItems: 'center', flexShrink: 0, border: 'none', background: 'none', color: 'inherit', cursor: 'pointer', padding: 0 },
  spacer: { width: '20px', flexShrink: 0 },
  icon: { display: 'grid', placeItems: 'center', flexShrink: 0 },
  name: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  rename: { flex: 1, minWidth: 0 },
  empty: { padding: tokens.spacingHorizontalM, color: tokens.colorNeutralForeground3 }
})

const ICONS: Record<number, React.ReactElement> = {
  [PDF_FORM_FIELD_TYPE.TEXTFIELD]: <TextField20Regular />,
  [PDF_FORM_FIELD_TYPE.CHECKBOX]: <CheckboxChecked20Regular />,
  [PDF_FORM_FIELD_TYPE.RADIOBUTTON]: <RadioButton20Regular />,
  [PDF_FORM_FIELD_TYPE.COMBOBOX]: <ChevronUpDown20Regular />,
  [PDF_FORM_FIELD_TYPE.LISTBOX]: <TextBulletListSquare20Regular />,
  [PDF_FORM_FIELD_TYPE.PUSHBUTTON]: <Button20Regular />,
  [PDF_FORM_FIELD_TYPE.SIGNATURE]: <Signature20Regular />
}

/** The kinds the filter offers, in the order of the component list. */
const KINDS: { type: number; label: string }[] = [
  { type: PDF_FORM_FIELD_TYPE.TEXTFIELD, label: 'Text fields' },
  { type: PDF_FORM_FIELD_TYPE.CHECKBOX, label: 'Check boxes' },
  { type: PDF_FORM_FIELD_TYPE.RADIOBUTTON, label: 'Radio buttons' },
  { type: PDF_FORM_FIELD_TYPE.COMBOBOX, label: 'Drop-down lists' },
  { type: PDF_FORM_FIELD_TYPE.LISTBOX, label: 'List boxes' },
  { type: PDF_FORM_FIELD_TYPE.PUSHBUTTON, label: 'Buttons' },
  { type: PDF_FORM_FIELD_TYPE.SIGNATURE, label: 'Signatures' }
]

interface Entry {
  widget: PdfWidgetAnnoObject
  page: number
}

/** A row of the tree: a single field, or the radio buttons that share a name (with a row for each button). */
type Node = { kind: 'field'; entry: Entry } | { kind: 'group'; name: string; entries: Entry[] }

function nodesOf(entries: Entry[], sortByName: boolean): Node[] {
  const nodes: Node[] = []
  const groups = new Map<string, Extract<Node, { kind: 'group' }>>()
  for (const entry of entries) {
    if (entry.widget.field.type === PDF_FORM_FIELD_TYPE.RADIOBUTTON) {
      const existing = groups.get(entry.widget.field.name)
      if (existing) existing.entries.push(entry)
      else {
        const group: Extract<Node, { kind: 'group' }> = { kind: 'group', name: entry.widget.field.name, entries: [entry] }
        groups.set(entry.widget.field.name, group)
        nodes.push(group)
      }
    } else nodes.push({ kind: 'field', entry })
  }
  const nameOf = (node: Node): string => (node.kind === 'field' ? node.entry.widget.field.name : node.name)
  if (sortByName) nodes.sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true, sensitivity: 'base' }))
  return nodes
}

/**
 * The Fields pane that goes with Prepare a form: every field of the document by page, with radio buttons that share a name
 * grouped, a filter by kind and an A to Z sort. A click selects the field on the page; double-click renames it; Delete removes it.
 */
export function FieldsPanel({ tabId, onClose }: { tabId: string; onClose(): void }): React.JSX.Element {
  const styles = useStyles()
  const doc = useMarkup((s) => s.docs[tabId])
  const selected = useFormAuthor((s) => s.selected)
  const more = useFormAuthor((s) => s.more)
  const scrollToPage = useWorkspace((s) => s.scrollToPage)
  const [sorted, setSorted] = useState(false)
  const [hidden, setHidden] = useState<Set<number>>(new Set())
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  // Every page's fields are needed, not just those of the pages that were drawn.
  useEffect(() => {
    void loadAllMarkup(tabId)
  }, [tabId, doc?.undo.length])

  const pages = useMemo(() => {
    const result: { page: number; nodes: Node[] }[] = []
    for (const key of Object.keys(doc?.pages ?? {}).map(Number).sort((a, b) => a - b)) {
      const entries = (doc?.pages[key]?.widgets ?? [])
        .filter((widget) => !hidden.has(widget.field.type))
        .map((widget): Entry => ({ widget, page: key }))
        // Reading order: top to bottom, then left to right.
        .sort((a, b) => a.widget.rect.origin.y - b.widget.rect.origin.y || a.widget.rect.origin.x - b.widget.rect.origin.x)
      if (entries.length > 0) result.push({ page: key, nodes: nodesOf(entries, sorted) })
    }
    return result
  }, [doc?.pages, hidden, sorted])
  const total = pages.reduce((sum, p) => sum + p.nodes.length, 0)

  const chosen = new Set(selected && selected.tabId === tabId ? [selected.id, ...more] : [])
  const choose = (entry: Entry, add = false): void => {
    selectWidget(tabId, entry.page, entry.widget.id, add)
    scrollToPage(tabId, entry.page, Math.max(0, entry.widget.rect.origin.y - 80), false)
  }
  const toggle = (key: string): void =>
    setClosed((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const startRename = (entry: Entry): void => {
    setRenaming(entry.widget.id)
    setDraft(entry.widget.field.name)
  }
  const commitRename = (entry: Entry): void => {
    const name = draft.trim()
    setRenaming(null)
    if (!name || name === entry.widget.field.name) return
    const taken = Object.values(doc?.pages ?? {}).some((page) => page.widgets.some((w) => w.id !== entry.widget.id && w.field.name === name))
    if (taken) {
      useWorkspace.getState().notify('error', `A field named ${name} already exists.`)
      return
    }
    void changeWidget(tabId, entry.page, entry.widget, { ...entry.widget, field: { ...entry.widget.field, name } } as PdfWidgetAnnoObject)
  }
  const selectedEntry = (): Entry | undefined => {
    if (!selected || selected.tabId !== tabId) return undefined
    const widget = doc?.pages[selected.page]?.widgets.find((w) => w.id === selected.id)
    return widget ? { widget, page: selected.page } : undefined
  }
  const setAll = (collapse: boolean): void =>
    setClosed(collapse ? new Set(pages.flatMap((p) => [`page:${p.page}`, ...p.nodes.filter((n) => n.kind === 'group').map((n) => `group:${(n as { name: string }).name}`)])) : new Set())

  const fieldRow = (entry: Entry, depth: number, label: string): React.JSX.Element => {
    const on = chosen.has(entry.widget.id)
    return (
      <div
        key={entry.widget.id}
        role="treeitem"
        aria-selected={on}
        tabIndex={0}
        className={mergeClasses(styles.row, on && styles.rowOn)}
        style={{ paddingLeft: depth * 16 }}
        onClick={(event) => choose(entry, event.shiftKey || event.ctrlKey || event.metaKey)}
        onDoubleClick={() => entry.widget.field.type !== PDF_FORM_FIELD_TYPE.RADIOBUTTON && startRename(entry)}
        onKeyDown={(event) => {
          if (event.key === 'Delete') void deleteWidget(tabId, entry.page, entry.widget)
          else if (event.key === 'Enter') choose(entry)
          else if (event.key === 'F2' && entry.widget.field.type !== PDF_FORM_FIELD_TYPE.RADIOBUTTON) startRename(entry)
        }}
      >
        <span className={styles.spacer} />
        <span className={styles.icon}>{ICONS[entry.widget.field.type] ?? <TextField20Regular />}</span>
        {renaming === entry.widget.id ? (
          <Input
            className={styles.rename}
            size="small"
            autoFocus
            aria-label="Field name"
            value={draft}
            onChange={(_event, data) => setDraft(data.value)}
            onBlur={() => commitRename(entry)}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Enter') commitRename(entry)
              else if (event.key === 'Escape') setRenaming(null)
            }}
          />
        ) : (
          <span className={styles.name}>{label}</span>
        )}
      </div>
    )
  }

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} aria-label="Close Fields" onClick={onClose} />
        <Text className={styles.grow} weight="semibold" size={400}>
          Fields
        </Text>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="Show only some kinds of field" relationship="label">
              <Button appearance={hidden.size > 0 ? 'primary' : 'subtle'} size="small" icon={<Filter20Regular />} aria-label="Filter fields" />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList
              checkedValues={{ kinds: KINDS.filter((kind) => !hidden.has(kind.type)).map((kind) => String(kind.type)) }}
              onCheckedValueChange={(_event, data) => setHidden(new Set(KINDS.filter((kind) => !data.checkedItems.includes(String(kind.type))).map((kind) => kind.type)))}
            >
              {KINDS.map((kind) => (
                <MenuItemCheckbox key={kind.type} name="kinds" value={String(kind.type)}>
                  {kind.label}
                </MenuItemCheckbox>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
        <Tooltip content="Sort by name (A to Z)" relationship="label">
          <Button appearance={sorted ? 'primary' : 'subtle'} size="small" icon={<TextSortAscending20Regular />} aria-label="Sort A to Z" aria-pressed={sorted} onClick={() => setSorted(!sorted)} />
        </Tooltip>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button appearance="subtle" size="small" icon={<MoreHorizontal20Regular />} aria-label="More field options" />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => setAll(false)}>Expand all</MenuItem>
              <MenuItem onClick={() => setAll(true)}>Collapse all</MenuItem>
              <MenuDivider />
              <MenuItem
                disabled={!selectedEntry()}
                onClick={() => {
                  const entry = selectedEntry()
                  if (entry) void deleteWidget(tabId, entry.page, entry.widget)
                }}
              >
                Delete selected field
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
      <div className={styles.tree} role="tree" aria-label="Fields">
        {!doc?.complete && total === 0 && (
          <Text className={styles.empty} size={200}>
            Reading the fields…
          </Text>
        )}
        {doc?.complete && total === 0 && (
          <Text className={styles.empty} size={200}>
            {hidden.size > 0 ? 'No fields of the chosen kinds.' : 'There are no fields yet. Choose a component and place it on the page.'}
          </Text>
        )}
        {pages.map(({ page, nodes }) => {
          const pageKey = `page:${page}`
          const open = !closed.has(pageKey)
          return (
            <div key={page} role="group">
              <div className={styles.row} role="treeitem" aria-expanded={open} onClick={() => toggle(pageKey)}>
                <button type="button" className={styles.twist} aria-label={open ? 'Collapse page' : 'Expand page'}>
                  {open ? <ChevronDown20Regular /> : <ChevronRight20Regular />}
                </button>
                <span className={styles.icon}>
                  <DocumentOnePage20Regular />
                </span>
                <span className={styles.name}>Page {page + 1}</span>
              </div>
              {open &&
                nodes.map((node) => {
                  if (node.kind === 'field') return fieldRow(node.entry, 1, node.entry.widget.field.name)
                  const groupKey = `group:${node.name}`
                  const groupOpen = !closed.has(groupKey)
                  const hasSelected = node.entries.some((entry) => chosen.has(entry.widget.id))
                  return (
                    <div key={groupKey} role="group">
                      <div
                        className={mergeClasses(styles.row, hasSelected && !groupOpen && styles.rowOn)}
                        style={{ paddingLeft: 16 }}
                        role="treeitem"
                        aria-expanded={groupOpen}
                        onClick={() => {
                          toggle(groupKey)
                          choose(node.entries[0])
                        }}
                      >
                        <button type="button" className={styles.twist} aria-label={groupOpen ? 'Collapse group' : 'Expand group'}>
                          {groupOpen ? <ChevronDown20Regular /> : <ChevronRight20Regular />}
                        </button>
                        <span className={styles.icon}>
                          <RadioButton20Regular />
                        </span>
                        <span className={styles.name}>{node.name}</span>
                      </div>
                      {groupOpen && node.entries.map((entry, index) => fieldRow(entry, 2, `Choice${index + 1}`))}
                    </div>
                  )
                })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
