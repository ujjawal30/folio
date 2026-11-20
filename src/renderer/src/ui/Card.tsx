import { makeStyles, mergeClasses, Text, tokens } from '@fluentui/react-components'
import { surfaces } from '../theme/surfaces'
import { density, elevation, radius } from '../theme/tokens'

const useStyles = makeStyles({
  card: {
    boxSizing: 'border-box',
    minWidth: 0,
    borderRadius: radius.card,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: elevation.card
  },
  padded: { padding: density.pad },
  interactive: {
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed }
  },
  hero: { borderRadius: radius.hero },
  tile: { flexShrink: 0, display: 'grid', placeItems: 'center' },
  tileRound: { borderRadius: radius.pill },
  eyebrow: { color: tokens.colorNeutralForeground3, textTransform: 'uppercase', letterSpacing: '0.06em' },
  sectionHeader: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: tokens.spacingHorizontalM, marginBottom: tokens.spacingVerticalM },
  sectionTitle: { display: 'flex', alignItems: 'baseline', gap: tokens.spacingHorizontalS, margin: 0 },
  count: { color: tokens.colorNeutralForeground3 },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalS,
    margin: tokens.spacingVerticalS,
    padding: tokens.spacingVerticalXXL,
    textAlign: 'center',
    color: tokens.colorNeutralForeground3,
    borderRadius: radius.card,
    border: `1px dashed ${tokens.colorNeutralStroke1}`
  },
  emptyActions: { display: 'flex', gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalS },
  wash: {
    padding: `${tokens.spacingVerticalXXXL} ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXL}`,
    backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${tokens.colorBrandBackground} 11%, transparent) 0%, transparent 100%)`
  },
  column: { margin: '0 auto', width: '100%', boxSizing: 'border-box' }
})

/** A surface on the canvas: rounded, outlined, lightly raised. `interactive` adds hover and press states. */
export function Card({
  interactive,
  padded,
  hero,
  className,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; padded?: boolean; hero?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return <div {...rest} className={mergeClasses(styles.card, padded && styles.padded, interactive && styles.interactive, hero && styles.hero, className)} />
}

/**
 * A square tile holding an icon, tinted from `color` (a tool's accent, or the brand). Pass `round` for a circle.
 * The icon is sized by `size` through the tile, so callers just pass the Fluent icon.
 */
export function IconTile({
  color = tokens.colorBrandForeground1,
  size = 36,
  round,
  children
}: {
  color?: string
  size?: number
  round?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <span
      className={mergeClasses(styles.tile, round && styles.tileRound)}
      style={{
        width: size,
        height: size,
        borderRadius: round ? undefined : size > 40 ? radius.card : radius.control,
        color,
        backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', width: Math.round(size * 0.6), height: Math.round(size * 0.6) }} className="folio-icon-tile">
        {children}
      </span>
    </span>
  )
}

/** The small capitals line above a title ("QUICK TASKS"). */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text size={200} weight="semibold" className={mergeClasses(styles.eyebrow, className)}>
      {children}
    </Text>
  )
}

/** A heading for a group of cards or rows: the title, an optional count, and actions at the right. */
export function SectionHeader({ title, count, actions }: { title: string; count?: number; actions?: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.sectionHeader}>
      <Text as="h3" size={500} weight="semibold" className={styles.sectionTitle}>
        {title}
        {count !== undefined && (
          <Text size={200} weight="regular" className={styles.count}>
            {count}
          </Text>
        )}
      </Text>
      {actions}
    </div>
  )
}

/** What a list or panel shows when it has nothing: say what it is for and offer the next step. */
export function EmptyState({
  icon,
  title,
  description,
  actions
}: {
  icon?: React.ReactNode
  title: string
  description?: string
  actions?: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.empty}>
      {icon}
      <Text weight="semibold" style={{ color: tokens.colorNeutralForeground1 }}>
        {title}
      </Text>
      {description && <Text size={200} align="center">{description}</Text>}
      {actions && <div className={styles.emptyActions}>{actions}</div>}
    </div>
  )
}

/** The top of a landing page: a wash of the accent colour fading into the canvas, around a centred column. */
export function HeroBand({ maxWidth = 1120, children }: { maxWidth?: number; children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.wash}>
      <div className={styles.column} style={{ maxWidth }}>
        {children}
      </div>
    </div>
  )
}

/** A centred column with a maximum width, for the body under a {@link HeroBand}. */
export function PageColumn({ maxWidth = 1120, children }: { maxWidth?: number; children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.column} style={{ maxWidth }}>
      {children}
    </div>
  )
}
