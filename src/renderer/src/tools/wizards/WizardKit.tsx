import { useState } from 'react'
import { Button, makeStyles, mergeClasses, Text, tokens } from '@fluentui/react-components'
import { DocumentText48Regular } from '@fluentui/react-icons'
import { requestCloseTab } from '../../store/edits'
import { useWorkspace } from '../../store/workspace'
import { layout, surfaces } from '../../theme/surfaces'
import { radius } from '../../theme/tokens'
import { Card } from '../../ui/index'
import { dropProps, TaskHeader } from '../TaskKit'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: surfaces.canvas },
  toolbar: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto' },
  tileDisabled: { cursor: 'default', ':hover': { outline: 'none' } },
  muted: { color: tokens.colorNeutralForeground3, textAlign: 'center' },
  // The page header with the tool's icon, a centred column, the options as pills over one card, a drop tile.
  headerV2: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, flexShrink: 0, minHeight: '64px', padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXL}`, backgroundColor: surfaces.chrome, borderBottom: `1px solid ${surfaces.stroke}` },
  pageColumn: { maxWidth: '1040px', margin: '0 auto', width: '100%', boxSizing: 'border-box', padding: `0 ${tokens.spacingHorizontalXL}` },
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
  children
}: {
  tabId: string
  title: string
  toolbar?: React.ReactNode
  actions?: React.ReactNode
  /** PDF files dropped anywhere on the page: the task takes them as the file it works on. */
  onDropPaths?: (paths: string[]) => void
  children: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  const toolId = useWorkspace((s) => s.tabs.find((tab) => tab.id === tabId)?.toolId)
  return (
    <div className={styles.root} data-frame="task-page">
      <div className={styles.headerV2}>
        <TaskHeader toolId={toolId} title={title} />
        <div className={styles.toolbar}>{toolbar}</div>
        <Button appearance="outline" onClick={() => void requestCloseTab(tabId)}>
          Close
        </Button>
        {actions}
      </div>
      <div className={styles.scroll} {...(onDropPaths ? dropProps(onDropPaths) : {})}>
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
  return (
    <>
      <div className={styles.pills} role="tablist" aria-label="Options">
        {options.map((option) => (
          <button key={option.id} type="button" role="tab" aria-selected={option.id === value} className={mergeClasses(styles.pill, option.id === value && styles.pillOn)} onClick={() => onChange(option.id)}>
            {option.label}
          </button>
        ))}
      </div>
      <Card hero padded>
        <div className={styles.cardContent}>{children}</div>
      </Card>
    </>
  )
}

/** The dashed tile that stands for "a file goes here"; a PDF can be dropped on it. */
export function FileTile({
  icon,
  onClick,
  label,
  disabled,
  onDropPaths
}: {
  icon?: React.ReactElement
  onClick?: () => void
  label?: string
  disabled?: boolean
  /** PDF files dropped on the tile (the tile says so). */
  onDropPaths?: (paths: string[]) => void
}): React.JSX.Element {
  const styles = useStyles()
  const [over, setOver] = useState(false)
  return (
    <button
      type="button"
      className={mergeClasses(styles.tileV2, over && styles.tileV2Over, (disabled || !onClick) && styles.tileDisabled)}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      {...(onDropPaths ? dropProps(onDropPaths, setOver) : {})}
    >
      {icon ?? <DocumentText48Regular />}
      {onClick && <span>{onDropPaths ? 'Select a file or drop one here' : 'Select a file'}</span>}
    </button>
  )
}

export function Centered({ children }: { children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return <div className={styles.centered}>{children}</div>
}

export function Muted({ children }: { children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text className={styles.muted} size={300}>
      {children}
    </Text>
  )
}
