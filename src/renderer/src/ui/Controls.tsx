import { useEffect, useState } from 'react'
import { Input, makeStyles, mergeClasses, Text, ToggleButton, tokens, Tooltip } from '@fluentui/react-components'
import { ChevronDown16Regular, ChevronRight16Regular } from '@fluentui/react-icons'
import { surfaces } from '../theme/surfaces'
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
  unit: { color: tokens.colorNeutralForeground3 },
  disclosure: { justifyContent: 'flex-start', alignSelf: 'stretch', paddingInline: tokens.spacingHorizontalXS },
  disclosed: { padding: tokens.spacingHorizontalS, borderRadius: radius.control, border: `1px solid ${surfaces.stroke}`, backgroundColor: tokens.colorNeutralBackground2 },
  number: { width: '100%', maxWidth: '124px' }
})

export interface SegmentItem {
  /** What the button is called (for the tooltip and screen readers). */
  label: string
  icon: React.ReactElement
  pressed?: boolean
  disabled?: boolean
  onClick(): void
}

/**
 * Buttons that belong together (bold, italic, underline; the four alignments), in one rounded track. Each is a toggle announced as
 * pressed or not. Mouse down does not take focus, so a text selection on the page survives a click.
 */
export function Segmented({ items, label, disabled }: { items: SegmentItem[]; label: string; disabled?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.segmented} role="group" aria-label={label}>
      {items.map((item) => (
        <Tooltip key={item.label} content={item.label} relationship="label">
          <ToggleButton
            className={styles.segment}
            size="small"
            appearance="subtle"
            icon={item.icon}
            aria-label={item.label}
            checked={!!item.pressed}
            disabled={disabled || item.disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={item.onClick}
          />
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
  className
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
    else if (next !== value) onChange(next)
  }
  return (
    <Input
      className={mergeClasses(styles.number, className)}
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
