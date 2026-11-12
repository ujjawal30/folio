import {
  Button,
  Checkbox,
  makeStyles,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  Select,
  Text,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import {
  ArrowRotateClockwise20Regular,
  ArrowRotateCounterclockwise20Regular,
  ArrowSwap20Regular,
  ChevronDown16Regular,
  Delete20Regular,
  DocumentAdd20Regular,
  DocumentArrowUp20Regular
} from '@fluentui/react-icons'
import {
  chooseFileToInsert,
  deletePages,
  formatPageRanges,
  insertBlankPages,
  openExtractDialog,
  rotatePages
} from '../../store/pages'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}` },
  title: { display: 'block', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`, color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  field: { padding: `0 ${tokens.spacingHorizontalS}`, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  icons: { display: 'flex', gap: tokens.spacingHorizontalXS, padding: `0 ${tokens.spacingHorizontalS}` },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed }
  },
  itemDisabled: {
    color: tokens.colorNeutralForegroundDisabled,
    cursor: 'default',
    ':hover': { backgroundColor: 'transparent' },
    ':active': { backgroundColor: 'transparent' }
  },
  chevron: { marginLeft: 'auto', display: 'grid' }
})

type Kind = 'custom' | 'all' | 'odd' | 'even'

const every = (selection: number[], count: number, test: (index: number) => boolean): boolean => {
  const wanted = Array.from({ length: count }, (_, i) => i).filter(test)
  return wanted.length > 0 && wanted.length === selection.length && wanted.every((page, i) => selection[i] === page)
}

/**
 * The top of the Organize pages panel: which pages are chosen, the one-click page options and Insert and Replace.
 * With no document open it shows the same controls, greyed out.
 */
export function OrganizePanelOptions({ tabId, hasDocument }: { tabId: string; hasDocument: boolean }): React.JSX.Element {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const count = useWorkspace((s) => s.documents[tabId]?.pageCount ?? 0)
  const patchView = useWorkspace((s) => s.patchView)

  const live = hasDocument && !!view?.organize
  const busy = view?.busy ?? false
  const selection = live ? view!.pageSelection : []
  const chosen = selection.length > 0
  const act = live && !busy

  const kind: Kind = every(selection, count, () => true) ? 'all' : every(selection, count, (i) => i % 2 === 0) ? 'odd' : every(selection, count, (i) => i % 2 === 1) ? 'even' : 'custom'
  const customLabel = !chosen ? 'No pages selected' : selection.length === 1 ? `Page ${selection[0] + 1}` : `Pages ${formatPageRanges(selection)}`

  const choose = (next: Kind): void => {
    if (next === 'custom') return
    const pages = Array.from({ length: count }, (_, i) => i).filter((i) => next === 'all' || (next === 'odd' ? i % 2 === 0 : i % 2 === 1))
    patchView(tabId, { pageSelection: pages })
  }

  const icon = (label: string, element: React.ReactElement, enabled: boolean, onClick: () => void): React.JSX.Element => (
    <Tooltip content={label} relationship="label">
      <Button appearance="subtle" icon={element} aria-label={label} disabled={!enabled} onClick={onClick} />
    </Tooltip>
  )

  const row = (label: string, element: React.ReactElement, enabled: boolean, onClick: () => void): React.JSX.Element => (
    <button className={mergeClasses(styles.item, !enabled && styles.itemDisabled)} disabled={!enabled} onClick={onClick}>
      {element}
      {label}
    </button>
  )

  return (
    <div className={styles.root}>
      <Text className={styles.title} size={200} weight="semibold">
        PAGES SELECTED
      </Text>
      <div className={styles.field}>
        <Select
          aria-label="Pages selected"
          disabled={!live}
          value={live ? kind : 'custom'}
          onChange={(_event, data) => choose(data.value as Kind)}
        >
          {(!live || kind === 'custom') && <option value="custom">{live ? customLabel : ''}</option>}
          <option value="all">All pages</option>
          <option value="odd">Odd pages</option>
          <option value="even">Even pages</option>
        </Select>
        <Checkbox
          label="Enable multi page selection"
          disabled={!live}
          checked={view?.organizeMulti ?? false}
          onChange={(_event, data) => patchView(tabId, { organizeMulti: data.checked === true })}
        />
      </div>

      <Text className={styles.title} size={200} weight="semibold">
        PAGE OPTIONS
      </Text>
      <div className={styles.icons}>
        {icon('Rotate counter-clockwise', <ArrowRotateCounterclockwise20Regular />, act && chosen, () => void rotatePages(tabId, selection, 3))}
        {icon('Rotate clockwise', <ArrowRotateClockwise20Regular />, act && chosen, () => void rotatePages(tabId, selection, 1))}
        {icon('Delete pages', <Delete20Regular />, act && chosen, () => void deletePages(tabId, selection))}
        {icon('Extract pages…', <DocumentArrowUp20Regular />, act && chosen, () => openExtractDialog(tabId))}
      </div>

      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <button className={mergeClasses(styles.item, !act && styles.itemDisabled)} disabled={!act}>
            <DocumentAdd20Regular />
            Insert
            <span className={styles.chevron}>
              <ChevronDown16Regular />
            </span>
          </button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={() => void chooseFileToInsert(tabId)}>Pages from a file…</MenuItem>
            <MenuItem onClick={() => void insertBlankPages(tabId, chosen ? selection[selection.length - 1] : count - 1)}>
              Blank page {chosen ? 'after the selection' : 'at the end'}
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      {row('Replace', <ArrowSwap20Regular />, act && chosen, () => void chooseFileToInsert(tabId, selection))}
    </div>
  )
}
