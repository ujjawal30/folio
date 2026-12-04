import {
  Button,
  Checkbox,
  makeStyles,
  mergeClasses,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Text,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import { Delete20Regular, LockClosed16Filled, MoreHorizontal20Regular, Open20Regular, Star20Filled, Star20Regular } from '@fluentui/react-icons'
import type { RecentFile } from '@shared/ipc'
import { activate } from '../shell/keys'
import { surfaces } from '../theme/surfaces'
import pdfDocIcon64 from '@assets/pdf-doc.targetsize-64.png'
import pdfDocIcon20 from '@assets/pdf-doc.targetsize-20.png'
import { folderName, folderOf, formatOpened, formatSize } from './format'

/** What a tile or row can do to a recent file. The page owns the state; these views only report. */
export interface FileActions {
  selected: Set<string>
  onSelect(path: string, on: boolean): void
  onOpen(file: RecentFile): void
  onStar(file: RecentFile): void
  onRemove(file: RecentFile): void
}

const useStyles = makeStyles({
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(176px, 1fr))', gap: tokens.spacingHorizontalL },
  card: {
    position: 'relative',
    cursor: 'pointer',
    borderRadius: tokens.borderRadiusXLarge,
    ':hover .home-card-extras': { opacity: 1 },
    ':hover .home-mat': { boxShadow: tokens.shadow8 },
    ':focus-within .home-card-extras': { opacity: 1 }
  },
  // The paper sits on a slightly tinted mat, so a white page does not vanish into a white card.
  mat: {
    position: 'relative',
    display: 'grid',
    placeItems: 'center',
    height: '176px',
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground3,
    border: `1px solid ${surfaces.stroke}`,
    overflow: 'hidden',
    transitionProperty: 'transform, box-shadow',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase
  },
  matSelected: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '-1px' },
  paper: { maxWidth: 'calc(100% - 32px)', maxHeight: '144px', objectFit: 'contain', boxShadow: tokens.shadow8, backgroundColor: '#fff' },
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
  extras: { position: 'absolute', top: '4px', display: 'flex', alignItems: 'center', opacity: 0, transition: 'opacity 100ms' },
  extrasOn: { opacity: 1 },
  extrasLeft: { left: '4px' },
  extrasRight: { right: '4px' },
  name: { display: 'block', marginTop: tokens.spacingVerticalS, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  meta: { display: 'block', color: tokens.colorNeutralForeground3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  list: { display: 'flex', flexDirection: 'column' },
  head: {
    display: 'grid',
    gridTemplateColumns: '32px minmax(0, 3fr) minmax(0, 2fr) 150px 80px 72px',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `0 ${tokens.spacingHorizontalS}`,
    color: tokens.colorNeutralForeground3,
    borderBottom: `1px solid ${surfaces.stroke}`,
    minHeight: '32px'
  },
  row: {
    display: 'grid',
    gridTemplateColumns: '32px minmax(0, 3fr) minmax(0, 2fr) 150px 80px 72px',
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
  nameCell: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, minWidth: 0 },
  actions: { display: 'flex', justifyContent: 'flex-end' }
})

/** The star and "more" menu shared by a tile and a row. */
function FileButtons({ file, actions, compact }: { file: RecentFile; actions: FileActions; compact?: boolean }): React.JSX.Element {
  return (
    <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} style={{ display: 'inline-flex' }}>
      <Tooltip content={file.pinned ? 'Remove from starred' : 'Add to starred'} relationship="label">
        <Button
          size="small"
          appearance="transparent"
          icon={file.pinned ? <Star20Filled /> : <Star20Regular />}
          aria-pressed={file.pinned}
          aria-label={file.pinned ? `Unstar ${file.name}` : `Star ${file.name}`}
          onClick={() => actions.onStar(file)}
        />
      </Tooltip>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Button size="small" appearance="transparent" icon={<MoreHorizontal20Regular />} aria-label={`More options for ${file.name}`} style={compact ? { minWidth: 0 } : undefined} />
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem icon={<Open20Regular />} onClick={() => actions.onOpen(file)}>
              Open
            </MenuItem>
            <MenuItem icon={file.pinned ? <Star20Regular /> : <Star20Filled />} onClick={() => actions.onStar(file)}>
              {file.pinned ? 'Remove from starred' : 'Add to starred'}
            </MenuItem>
            <MenuDivider />
            <MenuItem icon={<Delete20Regular />} onClick={() => actions.onRemove(file)}>
              Remove from recent
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </span>
  )
}

/** A first-page preview on its mat; the generic document icon stands in for a file with no preview or a locked one. */
export function FileThumb({ file, className }: { file: RecentFile; className?: string }): React.JSX.Element {
  const styles = useStyles()
  return file.thumbnail && !file.locked ? (
    <img className={mergeClasses(styles.paper, className)} src={file.thumbnail} alt="" />
  ) : (
    <img src={pdfDocIcon64} alt="" width={64} height={64} style={{ objectFit: 'contain' }} />
  )
}

export function FileGrid({ files, actions }: { files: RecentFile[]; actions: FileActions }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.grid}>
      {files.map((file) => {
        const chosen = actions.selected.has(file.path)
        return (
          <div
            key={file.path}
            className={styles.card}
            role="button"
            tabIndex={0}
            aria-label={`Open ${file.name}${file.locked ? ', password protected' : ''}`}
            onClick={() => actions.onOpen(file)}
            onKeyDown={activate(() => actions.onOpen(file))}
            title={file.path}
          >
            <div className={mergeClasses('home-mat', styles.mat, chosen && styles.matSelected)}>
              <FileThumb file={file} />
              {file.locked && (
                <span className={styles.lockBadge} role="img" aria-label="Password protected" title="Password protected">
                  <LockClosed16Filled />
                </span>
              )}
              <span
                className={mergeClasses('home-card-extras', styles.extras, styles.extrasLeft, chosen && styles.extrasOn)}
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <Checkbox aria-label={`Select ${file.name}`} checked={chosen} onChange={(_event, data) => actions.onSelect(file.path, !!data.checked)} />
              </span>
              <span className={mergeClasses('home-card-extras', styles.extras, styles.extrasRight, file.pinned && styles.extrasOn)}>
                <FileButtons file={file} actions={actions} compact />
              </span>
            </div>
            <Text className={styles.name} weight="semibold">
              {file.name}
            </Text>
            <Text size={200} className={styles.meta}>
              {formatOpened(file.openedAt)}
              {file.size !== undefined ? ` · ${formatSize(file.size)}` : ''}
            </Text>
          </div>
        )
      })}
    </div>
  )
}

export function FileList({ files, actions }: { files: RecentFile[]; actions: FileActions }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.list} role="table" aria-label="Files">
      <div className={styles.head} role="row">
        <span />
        <Text size={200}>Name</Text>
        <Text size={200}>Folder</Text>
        <Text size={200}>Opened</Text>
        <Text size={200}>Size</Text>
        <span />
      </div>
      {files.map((file) => {
        const chosen = actions.selected.has(file.path)
        return (
          <div
            key={file.path}
            role="row"
            tabIndex={0}
            aria-label={`Open ${file.name}${file.locked ? ', password protected' : ''}`}
            className={mergeClasses(styles.row, chosen && styles.rowSelected)}
            onClick={() => actions.onOpen(file)}
            onKeyDown={activate(() => actions.onOpen(file))}
            title={file.path}
          >
            <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
              <Checkbox aria-label={`Select ${file.name}`} checked={chosen} onChange={(_event, data) => actions.onSelect(file.path, !!data.checked)} />
            </span>
            <span className={styles.nameCell}>
              <img src={pdfDocIcon20} alt="" width={20} height={20} style={{ flexShrink: 0, objectFit: 'contain' }} />
              <Text className={styles.cell}>{file.name}</Text>
              {file.locked && (
                <span className={styles.lockInline} role="img" aria-label="Password protected" title="Password protected">
                  <LockClosed16Filled />
                </span>
              )}
            </span>
            <Text className={styles.cell} size={200} style={{ color: tokens.colorNeutralForeground3 }} title={folderOf(file.path)}>
              {folderName(file.path)}
            </Text>
            <Text className={styles.cell} size={200}>
              {formatOpened(file.openedAt)}
            </Text>
            <Text className={styles.cell} size={200}>
              {formatSize(file.size)}
            </Text>
            <span className={styles.actions}>
              <FileButtons file={file} actions={actions} compact />
            </span>
          </div>
        )
      })}
    </div>
  )
}
