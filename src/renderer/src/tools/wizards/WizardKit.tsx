import { Button, makeStyles, mergeClasses, Text, tokens } from '@fluentui/react-components'
import { DocumentText48Regular } from '@fluentui/react-icons'
import { requestCloseTab } from '../../store/edits'
import { layout, surfaces } from '../../theme/surfaces'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: surfaces.canvas },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flexShrink: 0,
    height: `${layout.commandBarHeight}px`,
    padding: `0 ${tokens.spacingHorizontalL}`,
    backgroundColor: surfaces.command,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  title: { flexShrink: 0 },
  toolbar: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto' },
  heading: { display: 'block', textAlign: 'center', margin: `${tokens.spacingVerticalXXXL} 0 ${tokens.spacingVerticalXXL}` },
  columns: { display: 'flex', justifyContent: 'center', gap: tokens.spacingHorizontalXXXL, padding: `0 ${tokens.spacingHorizontalXXL}` },
  options: { display: 'flex', flexDirection: 'column', minWidth: '180px', borderRight: `1px solid ${surfaces.stroke}` },
  option: {
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXL} ${tokens.spacingVerticalM} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRight: '2px solid transparent',
    marginRight: '-1px',
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase400,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { color: tokens.colorBrandForeground1 }
  },
  optionOn: { color: tokens.colorBrandForeground1, borderRight: `2px solid ${tokens.colorBrandForeground1}` },
  // A fixed width, so the option list does not move when the content of another option is wider or narrower.
  content: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, width: '420px', maxWidth: '100%', flexShrink: 0 },
  tile: {
    display: 'grid',
    placeItems: 'center',
    width: '168px',
    height: '218px',
    padding: 0,
    border: `1px solid ${surfaces.stroke}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground3,
    fontFamily: 'inherit',
    cursor: 'pointer',
    ':hover': { outline: `1px solid ${tokens.colorBrandStroke1}` },
    '& svg': { width: '56px', height: '56px' }
  },
  tileDisabled: { cursor: 'default', ':hover': { outline: 'none' } },
  muted: { color: tokens.colorNeutralForeground3, textAlign: 'center' },
  centered: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, padding: `0 ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXXXL}` }
})

/** The frame of a tool's own page: a header with the title, optional toolbar and actions, and a Close button. */
export function WizardPage({
  tabId,
  title,
  toolbar,
  actions,
  children
}: {
  tabId: string
  title: string
  toolbar?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <Text className={styles.title} weight="semibold" size={500}>
          {title}
        </Text>
        <div className={styles.toolbar}>{toolbar}</div>
        <Button appearance="outline" onClick={() => void requestCloseTab(tabId)}>
          Close
        </Button>
        {actions}
      </div>
      <div className={styles.scroll}>{children}</div>
    </div>
  )
}

export function WizardHeading({ children }: { children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text as="h1" className={styles.heading} size={700} weight="semibold">
      {children}
    </Text>
  )
}

/** A vertical list of choices at the left with a bar on the current one, and its content at the right. */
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
    <div className={styles.columns}>
      <div className={styles.options} role="tablist" aria-orientation="vertical">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={option.id === value}
            className={mergeClasses(styles.option, option.id === value && styles.optionOn)}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div className={styles.content}>{children}</div>
    </div>
  )
}

/** The grey document tile that stands for "a file goes here". */
export function FileTile({ icon, onClick, label, disabled }: { icon?: React.ReactElement; onClick?: () => void; label?: string; disabled?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <button
      type="button"
      className={mergeClasses(styles.tile, (disabled || !onClick) && styles.tileDisabled)}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {icon ?? <DocumentText48Regular />}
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
