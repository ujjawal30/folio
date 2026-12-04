import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import { radius } from '../theme/tokens'
import { surfaces } from '../theme/surfaces'

const useStyles = makeStyles({
  group: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    height: '32px',
    padding: `0 ${tokens.spacingHorizontalM}`,
    borderRadius: radius.pill,
    border: `1px solid ${surfaces.stroke}`,
    backgroundColor: surfaces.card,
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  on: {
    backgroundColor: tokens.colorBrandBackground,
    border: `1px solid ${tokens.colorBrandBackground}`,
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': { backgroundColor: tokens.colorBrandBackgroundHover }
  }
})

/** A pill button for choosing one of a few filters or groups. `selected` is announced as pressed. */
export function Chip({
  selected,
  icon,
  children,
  onClick
}: {
  selected?: boolean
  icon?: React.ReactNode
  children: React.ReactNode
  onClick?: () => void
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <button type="button" className={mergeClasses(styles.chip, selected && styles.on)} aria-pressed={!!selected} onClick={onClick}>
      {icon}
      {children}
    </button>
  )
}

/** A wrapping row of chips with an accessible name. */
export function ChipGroup({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.group} role="group" aria-label={label}>
      {children}
    </div>
  )
}
