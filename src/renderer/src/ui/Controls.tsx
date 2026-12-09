import { useEffect, useState } from 'react'
import { Button, Input, makeStyles, mergeClasses, Text, ToggleButton, tokens, Tooltip } from '@fluentui/react-components'
import { ChevronDown16Regular, ChevronRight16Regular } from '@fluentui/react-icons'
import { surfaces } from '../theme/surfaces'
import { IconTile } from './Card'
import { radius } from '../theme/tokens'

const useStyles = makeStyles({
  segmented: {
    display: 'inline-flex',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: '2px',
    padding: '2px',
    borderRadius: radius.control,
    backgroundColor: tokens.colorNeutralBackground3,
    border: `1px solid ${surfaces.stroke}`
  },
  segment: { minWidth: '28px', height: '26px', padding: 0 },
  segmentText: { padding: `0 ${tokens.spacingHorizontalS}`, flex: 1, minWidth: 0 },
  segmentedFill: { display: 'flex', alignSelf: 'stretch' },
  unit: { color: tokens.colorNeutralForeground3 },
  disclosure: { justifyContent: 'flex-start', alignSelf: 'stretch', paddingInline: tokens.spacingHorizontalXS },
  disclosed: { padding: tokens.spacingHorizontalS, borderRadius: radius.control, border: `1px solid ${surfaces.stroke}`, backgroundColor: tokens.colorNeutralBackground2 },
  number: { width: '100%', maxWidth: '124px' },
  numberFill: { maxWidth: 'none' },
  context: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}` },
  contextIcon: { display: 'inline-flex', flexShrink: 0, color: tokens.colorNeutralForeground2 },
  actions: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: tokens.spacingHorizontalS },
  actionsOne: { gridTemplateColumns: 'minmax(0, 1fr)' },
  action: { justifyContent: 'flex-start' },
  danger: { color: tokens.colorPaletteRedForeground1 },
  contextText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  oneLine: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  page: { display: 'inline-grid', alignSelf: 'flex-start', width: 'fit-content', gridTemplateColumns: 'repeat(3, 28px)', gridAutoRows: '28px', padding: '2px', borderRadius: radius.control, border: `1px solid ${surfaces.stroke}`, backgroundColor: tokens.colorNeutralBackground3 },
  cell: { minWidth: 0, width: '28px', height: '28px', padding: 0 },
  dot: { width: '8px', height: '8px', borderRadius: '50%', backgroundColor: tokens.colorNeutralForeground3 },
  dotOn: { backgroundColor: tokens.colorBrandForeground1, width: '10px', height: '10px' }
})

export interface SegmentItem {
  /** What the button is called (for the tooltip and screen readers). */
  label: string
  /** The icon, or none for a button that only has words. */
  icon?: React.ReactElement
  /** Words on the button (for a choice such as All pages / Only these pages). Without it the button is icon-only. */
  text?: string
  pressed?: boolean
  disabled?: boolean
  onClick(): void
}

/**
 * Buttons that belong together (bold, italic, underline; the four alignments), in one rounded track. Each is a toggle announced as
 * pressed or not. Mouse down does not take focus, so a text selection on the page survives a click.
 */
export function Segmented({ items, label, disabled, fill }: { items: SegmentItem[]; label: string; disabled?: boolean; fill?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={mergeClasses(styles.segmented, fill && styles.segmentedFill)} role="group" aria-label={label}>
      {items.map((item) => (
        <Tooltip key={item.label} content={item.label} relationship="label" visible={item.text ? false : undefined}>
          <ToggleButton
            className={mergeClasses(styles.segment, item.text && styles.segmentText)}
            size="small"
            appearance="subtle"
            icon={item.icon}
            aria-label={item.label}
            checked={!!item.pressed}
            disabled={disabled || item.disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={item.onClick}
          >
            {item.text}
          </ToggleButton>
        </Tooltip>
      ))}
    </div>
  )
}

/**
 * A number box with an optional unit after it. `commit: 'change'` applies every valid number as it is typed (cheap changes: a font
 * size); `'blur'` waits for Enter or for leaving the box (changes that rewrite the file, such as a position). A half-typed number
 * waits either way, and a number outside `min` to `max` is put back.
 */
export function NumberField({
  value,
  onChange,
  label,
  min,
  max,
  step,
  unit,
  digits = 2,
  commit = 'change',
  disabled,
  className,
  onClear,
  fill
}: {
  value: number | null
  onChange(value: number): void
  label: string
  min: number
  max: number
  step?: number
  unit?: string
  digits?: number
  commit?: 'change' | 'blur'
  disabled?: boolean
  className?: string
  /** Called when the box is emptied (so a form can say a number is needed instead of keeping the last one). */
  onClear?(): void
  /** Fills its column like a text box (next to text boxes in a form), instead of staying short. */
  fill?: boolean
}): React.JSX.Element {
  const styles = useStyles()
  const shown = (v: number | null): string => (v === null ? '' : String(Math.round(v * 10 ** digits) / 10 ** digits))
  const [text, setText] = useState(shown(value))
  useEffect(() => setText(shown(value)), [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const parse = (raw: string): number | null => {
    const next = Number(raw)
    return raw.trim() !== '' && Number.isFinite(next) && next >= min && next <= max ? Math.round(next * 10 ** digits) / 10 ** digits : null
  }
  const settle = (raw: string): void => {
    const next = parse(raw)
    if (next === null) setText(shown(value))
    // Compare with the value as shown (rounded): leaving a box untouched must not count as typing 1.21 over 1.2134.
    else if (next !== (value === null ? null : Number(shown(value)))) onChange(next)
  }
  return (
    <Input
      className={mergeClasses(styles.number, fill && styles.numberFill, className)}
      root={{ 'data-number-field': '' } as object}
      size="small"
      type="number"
      aria-label={label}
      disabled={disabled}
      min={min}
      max={max}
      step={step ?? 1}
      value={text}
      contentAfter={unit ? <Text size={200} className={styles.unit}>{unit}</Text> : undefined}
      onChange={(_event, data) => {
        setText(data.value)
        if (commit === 'change') {
          const next = parse(data.value)
          if (next !== null) onChange(next)
          else if (data.value.trim() === '') onClear?.()
        }
      }}
      onBlur={commit === 'blur' ? (event) => settle(event.currentTarget.value) : undefined}
      onKeyDown={commit === 'blur' ? (event) => event.key === 'Enter' && settle(event.currentTarget.value) : undefined}
    />
  )
}

/**
 * A row that opens more controls under it (not a menu: nothing pops up, and the arrow turns from right to down while it is open).
 * The button stays pressed while open and carries `aria-expanded`; what it opens sits right below in a box of its own. When it
 * cannot be used, `hint` says why.
 */
export function Disclosure({
  label,
  id,
  open,
  onToggle,
  disabled,
  hint,
  children
}: {
  label: string
  id: string
  open: boolean
  onToggle(): void
  disabled?: boolean
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  return (
    <>
      <ToggleButton
        className={styles.disclosure}
        appearance="subtle"
        size="small"
        icon={open ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
        checked={open}
        aria-expanded={open}
        aria-controls={id}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onToggle}
      >
        {label}
      </ToggleButton>
      {disabled && hint && (
        <Text size={200} className={styles.unit}>
          {hint}
        </Text>
      )}
      {open && (
        <div id={id} className={styles.disclosed}>
          {children}
        </div>
      )}
    </>
  )
}

/** The nine places on a page a piece of text can sit. */
export const PAGE_PLACES = ['top-left', 'top-center', 'top-right', 'center-left', 'center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const

const PLACE_NAMES: Record<string, string> = {
  'top-left': 'Top left',
  'top-center': 'Top center',
  'top-right': 'Top right',
  'center-left': 'Middle left',
  center: 'Middle center',
  'center-right': 'Middle right',
  'bottom-left': 'Bottom left',
  'bottom-center': 'Bottom center',
  'bottom-right': 'Bottom right'
}

/**
 * Where on the page: a small page with a dot for each of the nine places, the chosen one drawn larger and in the accent. `allowed`
 * limits the choice (a header has only the top three). Mouse down does not take focus.
 */
export function PositionGrid({ value, onChange, allowed, label = 'Position', disabled }: { value: string; onChange(place: string): void; allowed?: readonly string[]; label?: string; disabled?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.page} role="group" aria-label={label}>
      {PAGE_PLACES.map((place) => {
        const on = place === value
        return (
          <Tooltip key={place} content={PLACE_NAMES[place]} relationship="label">
            <Button
              className={styles.cell}
              size="small"
              appearance="subtle"
              aria-label={PLACE_NAMES[place]}
              aria-pressed={on}
              disabled={disabled || (allowed ? !allowed.includes(place) : false)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChange(place)}
              icon={<span className={mergeClasses(styles.dot, on && styles.dotOn)} />}
            />
          </Tooltip>
        )
      })}
    </div>
  )
}

/**
 * What a panel is about, at its top: a semibold line and a muted detail line, with an icon when the kind of thing matters. A selection
 * (the Edit panel's, an annotation's) has its icon on a tinted tile (`tile`); anything else has a plain icon or none. ("Text block", "3.26 x 0.33 in, page 1";
 * "Header and footer", "audit.pdf, 3 pages"). It is the first thing after the title bar.
 */
export function PanelContext({ icon, title, detail, label = 'Context', tile }: { icon?: React.ReactElement; title: string; detail?: string; label?: string; tile?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.context} role="status" aria-label={label} data-selection-header>
      {icon && tile && <IconTile size={32}>{icon}</IconTile>}
      {icon && !tile && (
        <span className={styles.contextIcon} aria-hidden="true">
          {icon}
        </span>
      )}
      <div className={styles.contextText}>
        <Text weight="semibold" size={300} className={styles.oneLine}>
          {title}
        </Text>
        {detail && (
          <Text size={200} className={mergeClasses(styles.oneLine, styles.unit)}>
            {detail}
          </Text>
        )}
      </div>
    </div>
  )
}

/** Commands on whatever is selected or open, two to a row (`columns={1}` for long names). Every button in it is an `ActionButton`. */
export function ActionGrid({ label, children, columns = 2 }: { label: string; children: React.ReactNode; columns?: 1 | 2 }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={mergeClasses(styles.actions, columns === 1 && styles.actionsOne)} role="group" aria-label={label}>
      {children}
    </div>
  )
}

/**
 * One command: an icon and its name, left-aligned in its cell. Mouse down does not take focus, so a selection on the page survives.
 * `danger` colours it for something that cannot be undone as easily (Delete).
 */
export function ActionButton({ label, icon, onClick, disabled, danger }: { label: string; icon: React.ReactElement; onClick(): void; disabled?: boolean; danger?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <Button className={mergeClasses(styles.action, danger && !disabled && styles.danger)} appearance="subtle" size="small" icon={icon} disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={onClick}>
      {label}
    </Button>
  )
}
