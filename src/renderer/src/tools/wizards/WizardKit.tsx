import { useId, useState } from 'react'
import { makeStyles, mergeClasses, Text, tokens } from '@fluentui/react-components'
import { DocumentText48Regular } from '@fluentui/react-icons'
import { toolById } from '@shared/tools'
import { requestCloseTab } from '../../store/edits'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import { radius } from '../../theme/tokens'
import { Card, PageHeader } from '../../ui/index'
import { dropProps, fileDropProps } from '../TaskKit'
import { ToolIcon } from '../toolIcons'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: surfaces.canvas },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto' },
  tileDisabled: { cursor: 'default', ':hover': { outline: 'none' } },
  muted: { color: tokens.colorNeutralForeground3, textAlign: 'center' },
  mutedLeft: { textAlign: 'left' },
  // A centred column, the options as pills over one card, a drop tile.
  pageColumn: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100%',
    maxWidth: '1040px',
    margin: '0 auto',
    width: '100%',
    boxSizing: 'border-box',
    padding: `0 ${tokens.spacingHorizontalXL}`
  },
  headingV2: { display: 'block', textAlign: 'center', margin: `${tokens.spacingVerticalXXL} 0 ${tokens.spacingVerticalL}` },
  pills: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: tokens.spacingHorizontalS, marginBottom: tokens.spacingVerticalL },
  pill: { height: '34px', padding: `0 ${tokens.spacingHorizontalL}`, borderRadius: radius.pill, border: `1px solid ${surfaces.stroke}`, backgroundColor: surfaces.card, color: tokens.colorNeutralForeground1, fontFamily: 'inherit', fontSize: tokens.fontSizeBase300, cursor: 'pointer', ':hover': { backgroundColor: surfaces.hover } },
  pillOn: { backgroundColor: tokens.colorBrandBackground, border: `1px solid ${tokens.colorBrandBackground}`, color: tokens.colorNeutralForegroundOnBrand, ':hover': { backgroundColor: tokens.colorBrandBackgroundHover } },
  cardContent: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, width: '100%', maxWidth: '560px', margin: '0 auto' },
  tileV2: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalS,
    width: '240px',
    height: '170px',
    padding: tokens.spacingHorizontalL,
    boxSizing: 'border-box',
    border: `2px dashed ${tokens.colorNeutralStroke1}`,
    borderRadius: radius.hero,
    backgroundColor: surfaces.card,
    color: tokens.colorNeutralForeground3,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase200,
    cursor: 'pointer',
    ':hover': { border: `2px dashed ${tokens.colorBrandStroke1}`, color: tokens.colorNeutralForeground2 },
    '& svg': { width: '40px', height: '40px', color: tokens.colorBrandForeground1 }
  },
  tileV2Over: { border: `2px dashed ${tokens.colorBrandStroke1}`, backgroundColor: surfaces.selected },
  centered: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, padding: `0 ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXXXL}` }
})

/** The frame of a tool's own page: a header with the title, optional toolbar and actions, and a Close button. */
export function WizardPage({
  tabId,
  title,
  toolbar,
  actions,
  onDropPaths,
  onDropFiles,
  children
}: {
  tabId: string
  title: string
  toolbar?: React.ReactNode
  actions?: React.ReactNode
  /** PDF files dropped anywhere on the page: the task takes them as the file it works on. */
  onDropPaths?: (paths: string[]) => void
  /** Any external files dropped anywhere on the page (used by Create/Convert wizards). */
  onDropFiles?: (files: File[]) => void
  children: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  const toolId = useWorkspace((s) => s.tabs.find((tab) => tab.id === tabId)?.toolId)
  const tool = toolId ? toolById(toolId) : undefined
  const drop = onDropFiles ? fileDropProps(onDropFiles) : onDropPaths ? dropProps(onDropPaths) : {}
  return (
    <div className={styles.root} data-frame="task-page" {...drop}>
      <PageHeader
        icon={tool && <ToolIcon id={tool.id} />}
        accent={tool?.accent}
        title={title}
        description={tool?.description}
        toolbar={toolbar}
        onClose={() => void requestCloseTab(tabId)}
        actions={actions}
      />
      <div className={styles.scroll}>
        <div className={styles.pageColumn}>{children}</div>
      </div>
    </div>
  )
}

export function WizardHeading({ children }: { children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text as="h1" className={styles.headingV2} size={600} weight="semibold">
      {children}
    </Text>
  )
}

/** The options as a row of pills over one card holding the content of the chosen one. */
export function OptionColumns<T extends string>({
  options,
  value,
  onChange,
  children
}: {
  options: { id: T; label: string }[]
  value: T
  onChange(id: T): void
  children: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  const baseId = useId()
  const onKeyDown = (event: React.KeyboardEvent, index: number): void => {
    let next = -1
    if (event.key === 'ArrowRight') next = (index + 1) % options.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = options.length - 1
    if (next < 0) return
    event.preventDefault()
    const option = options[next]
    onChange(option.id)
    document.getElementById(`${baseId}-tab-${option.id}`)?.focus()
  }
  return (
    <>
      <div className={styles.pills} role="tablist" aria-label="Options">
        {options.map((option, index) => (
          <button
            key={option.id}
            id={`${baseId}-tab-${option.id}`}
            type="button"
            role="tab"
            aria-selected={option.id === value}
            aria-controls={`${baseId}-panel`}
            tabIndex={option.id === value ? 0 : -1}
            className={mergeClasses(styles.pill, option.id === value && styles.pillOn)}
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <Card hero padded id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${value}`}>
        <div className={styles.cardContent}>{children}</div>
      </Card>
    </>
  )
}

/** The dashed tile that stands for "a file goes here"; files can be dropped on it when drop handlers are given. */
export function FileTile({
  icon,
  onClick,
  label,
  actionLabel,
  disabled,
  onDropPaths,
  onDropFiles
}: {
  icon?: React.ReactElement
  onClick?: () => void
  label?: string
  actionLabel?: string
  disabled?: boolean
  /** PDF files dropped on the tile. */
  onDropPaths?: (paths: string[]) => void
  /** Any external files dropped on the tile. */
  onDropFiles?: (files: File[]) => void
}): React.JSX.Element {
  const styles = useStyles()
  const [over, setOver] = useState(false)
  if (!onClick) {
    return (
      <div className={mergeClasses(styles.tileV2, styles.tileDisabled)} aria-hidden="true">
        {icon ?? <DocumentText48Regular />}
      </div>
    )
  }
  const hasDrop = !!(onDropFiles || onDropPaths)
  const drop = onDropFiles
    ? fileDropProps(onDropFiles, setOver, disabled)
    : onDropPaths
      ? dropProps(onDropPaths, setOver, disabled)
      : {}
  return (
    <button
      type="button"
      className={mergeClasses(styles.tileV2, over && !disabled && styles.tileV2Over, disabled && styles.tileDisabled)}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      {...drop}
    >
      {icon ?? <DocumentText48Regular />}
      <span>{actionLabel ?? (hasDrop ? 'Choose a file or drop one here' : 'Choose a file')}</span>
    </button>
  )
}

export function Centered({ children }: { children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return <div className={styles.centered}>{children}</div>
}

export function Muted({ children, align = 'center' }: { children: React.ReactNode; align?: 'left' | 'center' }): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text className={mergeClasses(styles.muted, align === 'left' && styles.mutedLeft)} size={300}>
      {children}
    </Text>
  )
}
