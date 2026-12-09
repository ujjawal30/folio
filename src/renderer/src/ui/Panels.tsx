import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  mergeClasses,
  Spinner,
  Text,
  tokens
} from '@fluentui/react-components'
import { ArrowLeft20Regular, Dismiss20Regular } from '@fluentui/react-icons'
import { surfaces } from '../theme/surfaces'
import { density, radius } from '../theme/tokens'
import { IconTile } from './Card'

const useStyles = makeStyles({
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minHeight: '48px',
    padding: `0 ${tokens.spacingHorizontalM} 0 ${density.pad}`,
    boxSizing: 'border-box',
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  title: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', margin: 0 },
  titleIcon: { display: 'inline-flex', flexShrink: 0, color: tokens.colorBrandForeground1 },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalM} ${density.pad}` },
  sectionDivider: { borderBottom: `1px solid ${surfaces.stroke}` },
  sectionTitleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalS, minHeight: '24px' },
  description: { color: tokens.colorNeutralForeground3 },
  apply: {
    position: 'sticky',
    bottom: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalM} ${density.pad}`,
    backgroundColor: surfaces.inspector,
    borderTop: `1px solid ${surfaces.stroke}`
  },
  applyRow: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: tokens.spacingHorizontalS },
  applyNote: { color: tokens.colorNeutralForeground3 },
  kbd: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '20px',
    height: '20px',
    padding: '0 6px',
    boxSizing: 'border-box',
    borderRadius: radius.control,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderBottomWidth: '2px',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground2,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase200
  },
  kbdRow: { display: 'inline-flex', alignItems: 'center', gap: '3px' },
  pageHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flexShrink: 0,
    minHeight: '64px',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXL}`,
    backgroundColor: surfaces.chrome,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  pageIdentity: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, minWidth: 0 },
  pageHeaderText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  pageOneLine: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  pageToolbar: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  pageClose: { flexShrink: 0 }
})

/** Full-width header bar for tab pages (PDF tools and Settings): tinted icon tile, title, description, optional toolbar, Close button and extra actions. */
export function PageHeader({
  icon,
  accent,
  title,
  description,
  toolbar,
  onClose,
  actions
}: {
  icon?: React.ReactNode
  accent?: string
  title: string
  description?: string
  toolbar?: React.ReactNode
  onClose?: () => void
  actions?: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.pageHeader}>
      <div className={styles.pageIdentity}>
        {icon && (
          <IconTile color={accent} size={40}>
            {icon}
          </IconTile>
        )}
        <div className={styles.pageHeaderText}>
          <Text weight="semibold" size={500} className={styles.pageOneLine}>
            {title}
          </Text>
          {description && (
            <Text size={200} className={mergeClasses(styles.pageOneLine, styles.description)}>
              {description}
            </Text>
          )}
        </div>
      </div>
      <div className={styles.pageToolbar}>{toolbar}</div>
      {onClose && (
        <Button appearance="outline" className={styles.pageClose} onClick={onClose}>
          Close
        </Button>
      )}
      {actions}
    </div>
  )
}

/** The title row of a docked panel (Navigator, Inspector): optional back arrow, the panel's icon, title, actions, and a close button. */
export function PanelHeader({
  title,
  icon,
  onBack,
  onClose,
  actions
}: {
  title: string
  /** The panel's own icon (its tool's), drawn plain before the title. Every panel has one, so the title bars read alike. */
  icon?: React.ReactElement
  onBack?: () => void
  onClose?: () => void
  actions?: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.header}>
      {onBack && <Button size="small" appearance="subtle" icon={<ArrowLeft20Regular />} aria-label="Back" onClick={onBack} />}
      {icon && (
        <span className={styles.titleIcon} aria-hidden="true">
          {icon}
        </span>
      )}
      <Text as="h2" size={400} weight="semibold" className={styles.title}>
        {title}
      </Text>
      {actions}
      {onClose && <Button size="small" appearance="subtle" icon={<Dismiss20Regular />} aria-label={`Close ${title}`} onClick={onClose} />}
    </div>
  )
}

/** A titled group of controls inside a panel or form. Sections are separated by a thin rule unless `last`. */
export function FormSection({
  title,
  description,
  last,
  actions,
  children
}: {
  title?: string
  description?: string
  last?: boolean
  /** A control at the right of the title (the gear that opens a section's defaults). */
  actions?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <section className={mergeClasses(styles.section, !last && styles.sectionDivider)} aria-label={title}>
      {title && (
        <div className={styles.sectionTitleRow}>
          <Text weight="semibold" size={300}>
            {title}
          </Text>
          {actions}
        </div>
      )}
      {description && (
        <Text size={200} className={styles.description}>
          {description}
        </Text>
      )}
      {children}
    </section>
  )
}

/** The footer of an option form: Cancel and the one button that does the work. Sticks to the bottom of its panel. */
export function ApplyBar({
  onApply,
  onCancel,
  applyLabel = 'Apply',
  cancelLabel = 'Cancel',
  disabled,
  busy,
  extra,
  summary,
  disabledReason
}: {
  onApply: () => void
  onCancel?: () => void
  applyLabel?: string
  cancelLabel?: string
  disabled?: boolean
  busy?: boolean
  /** A secondary action at the left of the bar (for example Remove protection). */
  extra?: React.ReactNode
  /** One line on what the button will do ("Adds to all 3 pages"). */
  summary?: string
  /** One line on why the button is disabled; it replaces the summary while it is. */
  disabledReason?: string
}): React.JSX.Element {
  const styles = useStyles()
  const note = disabled && disabledReason ? disabledReason : summary
  return (
    <div className={styles.apply}>
      {note && (
        <Text size={200} className={styles.applyNote} role="status" data-apply-note>
          {note}
        </Text>
      )}
      <div className={styles.applyRow}>
        {extra && <div style={{ marginRight: 'auto' }}>{extra}</div>}
        {busy && <Spinner size="tiny" />}
        {onCancel && (
          <Button onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
        )}
        <Button appearance="primary" onClick={onApply} disabled={disabled || busy}>
          {applyLabel}
        </Button>
      </div>
    </div>
  )
}

/** A keyboard shortcut as key caps: `<Kbd keys="Ctrl+Shift+T" />`. */
export function Kbd({ keys }: { keys: string }): React.JSX.Element {
  const styles = useStyles()
  return (
    <span className={styles.kbdRow} aria-label={keys}>
      {keys.split(/\+(?!$)/).map((key, index) => (
        <kbd key={`${key}${index}`} className={styles.kbd}>
          {key}
        </kbd>
      ))}
    </span>
  )
}

const SHEET_WIDTH = { sm: 400, md: 560, lg: 760 } as const

/**
 * The one dialog wrapper: a title, a body and a row of actions, in three widths. Use it for anything that must
 * block (an irreversible step, a password) and keep everything else in a panel or a toast. `alert` makes it a
 * question that cannot be dismissed by clicking outside (Escape still answers "cancel"); `onSubmit` makes the body a
 * form, so Enter takes the primary action.
 */
export function Sheet({
  open,
  onClose,
  title,
  size = 'md',
  children,
  actions,
  alert = false,
  onSubmit
}: {
  open: boolean
  onClose: () => void
  title: string
  size?: keyof typeof SHEET_WIDTH
  children: React.ReactNode
  actions?: React.ReactNode
  alert?: boolean
  onSubmit?: () => void
}): React.JSX.Element {
  const body = (
    <DialogBody>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>{children}</DialogContent>
      {actions && <DialogActions>{actions}</DialogActions>}
    </DialogBody>
  )
  return (
    <Dialog open={open} onOpenChange={(_event, data) => !data.open && onClose()} modalType={alert ? 'alert' : 'modal'}>
      <DialogSurface style={{ maxWidth: SHEET_WIDTH[size], width: '100%', borderRadius: radius.hero }}>
        {onSubmit ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              onSubmit()
            }}
          >
            {body}
          </form>
        ) : (
          body
        )}
      </DialogSurface>
    </Dialog>
  )
}
