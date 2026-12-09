import { Button, makeStyles, Text, tokens } from '@fluentui/react-components'
import { CheckmarkCircle20Filled, Dismiss16Regular, ErrorCircle20Filled, Info20Filled, Warning20Filled } from '@fluentui/react-icons'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'

export type InfoIntent = 'info' | 'success' | 'warning' | 'danger'

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    borderRadius: radius.control,
    borderLeft: '3px solid transparent'
  },
  text: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' },
  actions: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, flexShrink: 0 }
})

const LOOK: Record<InfoIntent, { fill: string; edge: string; Icon: typeof Info20Filled }> = {
  info: { fill: surfaces.bannerInfo, edge: surfaces.bannerInfoEdge, Icon: Info20Filled },
  success: { fill: surfaces.bannerSuccess, edge: surfaces.bannerSuccessEdge, Icon: CheckmarkCircle20Filled },
  warning: { fill: surfaces.bannerWarning, edge: surfaces.bannerWarningEdge, Icon: Warning20Filled },
  danger: { fill: surfaces.bannerDanger, edge: surfaces.bannerDangerEdge, Icon: ErrorCircle20Filled }
}

/**
 * A banner under the toolbar: protected file, signature state, fillable form, saved copy. Use `actions` for
 * buttons ("Details") and `onDismiss` when the user may close it. Errors and warnings are announced.
 */
export function InfoBar({
  intent = 'info',
  title,
  children,
  actions,
  onDismiss
}: {
  intent?: InfoIntent
  title?: string
  children?: React.ReactNode
  actions?: React.ReactNode
  onDismiss?: () => void
}): React.JSX.Element {
  const styles = useStyles()
  const { fill, edge, Icon } = LOOK[intent]
  return (
    <div className={styles.bar} style={{ backgroundColor: fill, borderLeftColor: edge }} role={intent === 'danger' || intent === 'warning' ? 'alert' : 'status'}>
      <span style={{ color: edge, display: 'inline-grid' }}>
        <Icon />
      </span>
      <div className={styles.text}>
        {title && <Text weight="semibold">{title}</Text>}
        {children && <Text size={title ? 200 : 300}>{children}</Text>}
      </div>
      {(actions || onDismiss) && (
        <div className={styles.actions}>
          {actions}
          {onDismiss && <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} aria-label="Dismiss message" onClick={onDismiss} />}
        </div>
      )}
    </div>
  )
}
