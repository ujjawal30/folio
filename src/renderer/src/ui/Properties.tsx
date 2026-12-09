import { Button, Checkbox, Input, makeStyles, mergeClasses, Radio, RadioGroup, Select, Slider, Text, tokens } from '@fluentui/react-components'
import { surfaces } from '../theme/surfaces'
import { Segmented } from './Controls'
import { radius } from '../theme/tokens'

/** The line widths and text sizes every size control offers (points). */
export const LINE_WIDTHS = [1, 1.5, 2, 3, 4, 6, 8, 12]
export const TEXT_SIZES = [8, 10, 12, 14, 16, 18, 24, 32, 48]

const useStyles = makeStyles({
  swatches: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  swatch: {
    width: '20px',
    height: '20px',
    padding: 0,
    boxSizing: 'border-box',
    borderRadius: '50%',
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    cursor: 'pointer',
    ':disabled': { opacity: 0.4, cursor: 'default' }
  },
  swatchOn: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '1px' },
  // The native colour box is square; clip it to a dot the size of the others.
  customWrap: { position: 'relative', width: '20px', height: '20px', borderRadius: '50%', overflow: 'hidden', border: `1px solid ${tokens.colorNeutralStroke1}`, boxSizing: 'border-box', flexShrink: 0 },
  custom: { position: 'absolute', left: '-6px', top: '-6px', width: '34px', height: '34px', padding: 0, border: 'none', background: 'none', cursor: 'pointer' },
  inline: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, minWidth: 0 },
  slider: { flex: 1, minWidth: '96px' },
  // Fluent draws a notch on the rail at every step; a percent slider wants a plain rail.
  rail: { '::before': { backgroundImage: 'none' } },
  value: { minWidth: '36px', textAlign: 'right', color: tokens.colorNeutralForeground2 },
  grid: { display: 'grid', gridTemplateColumns: 'minmax(80px, 34%) minmax(0, 1fr)', alignItems: 'center', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalS },
  rowLabel: { color: tokens.colorNeutralForeground3 },
  // What sits in a row's control column fills it (a text box is as wide as the select above it), except number fields, which are short on purpose.
  cell: { minWidth: 0, '& > .fui-Input:not([data-number-field]), & > .fui-Select, & > .fui-Combobox, & > .fui-Dropdown, & > .fui-Textarea': { width: '100%', maxWidth: 'none', boxSizing: 'border-box' } },
  wide: { gridColumn: '1 / -1' },
  rowHint: { gridColumn: '2', color: tokens.colorNeutralForeground3 },
  sectionTitle: { margin: 0, display: 'block' },
  frame: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
  body: { flex: 1, minHeight: 0, overflowY: 'auto' },
  footer: { flexShrink: 0 },
  scope: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  stamps: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: tokens.spacingHorizontalS },
  stampTile: { height: '40px', borderRadius: radius.control, fontWeight: tokens.fontWeightBold, fontSize: tokens.fontSizeBase200, letterSpacing: '0.02em', backgroundColor: 'transparent', minWidth: 0 },
  stampTileOn: { outlineWidth: '2px', outlineStyle: 'solid', outlineOffset: '2px', backgroundColor: tokens.colorNeutralBackground3 },
  problem: { color: tokens.colorPaletteRedForeground1 },
  choice: { display: 'flex', flexDirection: 'column' },
  // One choice of a ChoiceList: a boxed row, with the chosen one outlined in the accent.
  option: { display: 'flex', flexDirection: 'column', width: '100%', boxSizing: 'border-box', padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, marginBottom: tokens.spacingVerticalS, borderRadius: radius.control, border: `1px solid ${surfaces.stroke}`, backgroundColor: tokens.colorNeutralBackground2 },
  optionOn: { border: `1px solid ${tokens.colorBrandStroke1}`, backgroundColor: tokens.colorBrandBackground2 },
  choiceText: { paddingLeft: '36px', marginBottom: tokens.spacingVerticalS, color: tokens.colorNeutralForeground3 },
  choiceBody: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, paddingLeft: '36px', marginTop: '6px', marginBottom: tokens.spacingVerticalS }
})

const COLOR_NAMES: Record<string, string> = {
  transparent: 'Transparent',
  '#000000': 'Black',
  '#1f1f1f': 'Charcoal',
  '#7a7574': 'Gray',
  '#eeeeee': 'Light gray',
  '#ffffff': 'White',
  '#ffd400': 'Yellow',
  '#ffffe0': 'Light yellow',
  '#fff4ce': 'Warm cream',
  '#ff8c00': 'Orange',
  '#e81123': 'Red',
  '#e3008c': 'Magenta',
  '#8764b8': 'Purple',
  '#f3e5f5': 'Light purple',
  '#0078d4': 'Blue',
  '#0563c1': 'Blue',
  '#e0f0ff': 'Light blue',
  '#e6f2ff': 'Light blue',
  '#107c10': 'Green',
  '#e6f4ea': 'Light green',
  '#e8f5e9': 'Light green'
}

const colorName = (color: string): string => COLOR_NAMES[color.toLowerCase()] ?? color

/**
 * A row of color dots (`transparent` shows as a struck-through dot). `colors` is the palette (the ink colors or the redaction fills); every dot is a button named
 * "<itemLabel>: <color name>", pressed when it is the current one. Mouse down does not take focus, so a text
 * selection on the page survives a click. `custom` adds a picker for any other color.
 */
export function ColorSwatches({
  colors,
  value,
  onChange,
  label = 'Color',
  itemLabel = label,
  custom,
  disabled
}: {
  colors: readonly string[]
  value: string | null | undefined
  onChange: (color: string) => void
  /** Names the group for a screen reader. */
  label?: string
  /** Names each dot: "<itemLabel>: <color name>". */
  itemLabel?: string
  custom?: boolean
  disabled?: boolean
}): React.JSX.Element {
  const styles = useStyles()
  const current = (value ?? '').toLowerCase()
  return (
    <div className={styles.swatches} role="group" aria-label={label}>
      {colors.map((color) => {
        const name = colorName(color)
        return (
          <button
            key={color}
            type="button"
            title={name}
            aria-label={`${itemLabel}: ${name}`}
            aria-pressed={current === color.toLowerCase()}
            disabled={disabled}
            className={mergeClasses(styles.swatch, current === color.toLowerCase() && styles.swatchOn)}
            style={color === 'transparent' ? { backgroundImage: 'linear-gradient(135deg, transparent 45%, #C50F1F 45%, #C50F1F 55%, transparent 55%)' } : { backgroundColor: color }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChange(color)}
          />
        )
      })}
      {custom && (
        <span className={styles.customWrap}>
          <input type="color" className={styles.custom} aria-label="Custom color" disabled={disabled} value={/^#[0-9a-f]{6}$/i.test(current) ? current : '#000000'} onChange={(event) => onChange(event.target.value.toUpperCase())} />
        </span>
      )}
    </div>
  )
}

/** Opacity from 10 to 100 percent, as a slider with its value. `value` is 0 to 1. */
export function OpacityField({ value, onChange, label = 'Opacity', disabled }: { value: number; onChange: (opacity: number) => void; label?: string; disabled?: boolean }): React.JSX.Element {
  const styles = useStyles()
  const percent = Math.round(value * 100)
  return (
    <div className={styles.inline}>
      <Slider className={styles.slider} rail={{ className: styles.rail }} size="small" min={10} max={100} step={1} value={percent} disabled={disabled} aria-label={label} onChange={(_event, data) => onChange(data.value / 100)} />
      <Text size={200} className={styles.value}>
        {percent}%
      </Text>
    </div>
  )
}

/** A line width or a text size, in points, from a select. The current value is always offered, even if it is not in the list. */
export function SizeField({
  kind,
  value,
  onChange,
  label,
  options,
  disabled
}: {
  kind: 'line' | 'text'
  value: number
  onChange: (size: number) => void
  label?: string
  options?: readonly number[]
  disabled?: boolean
}): React.JSX.Element {
  const list = options ?? (kind === 'line' ? LINE_WIDTHS : TEXT_SIZES)
  const sizes = list.includes(value) ? list : [...list, value].sort((a, b) => a - b)
  return (
    <Select size="small" aria-label={label ?? (kind === 'line' ? 'Line width' : 'Text size')} value={String(value)} disabled={disabled} onChange={(_event, data) => onChange(Number(data.value))}>
      {sizes.map((size) => (
        <option key={size} value={size}>
          {size} pt
        </option>
      ))}
    </Select>
  )
}

/** A list of labelled properties: the label at the left, the control at the right, one rhythm for every panel. */
export function PropertyGrid({ children }: { children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return <div className={styles.grid}>{children}</div>
}

/** `stacked` puts the label above a control that needs the full width (a row of colour dots). */
export function PropertyRow({ label, hint, stacked, children }: { label: string; hint?: string; stacked?: boolean; children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <>
      <Text size={200} className={mergeClasses(styles.rowLabel, stacked && styles.wide)}>
        {label}
      </Text>
      <div className={mergeClasses(styles.cell, stacked && styles.wide)}>{children}</div>
      {hint && (
        <Text size={200} className={styles.rowHint}>
          {hint}
        </Text>
      )}
    </>
  )
}

/** The title of a group of controls in a panel: sentence case, semibold. (Not the small capitals of the old panels.) */
export function SectionTitle({ children }: { children: React.ReactNode }): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text as="h3" size={300} weight="semibold" className={styles.sectionTitle}>
      {children}
    </Text>
  )
}

/**
 * The frame of a panel in the Inspector: the shared header on top, a body that scrolls, and a footer that stays in view
 * (put an `ApplyBar` there). `PanelHeader` itself comes from the kit; this only fixes how the three parts sit.
 */
export function PanelFrame({ header, footer, children, label }: { header: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode; label?: string }): React.JSX.Element {
  const styles = useStyles()
  return (
    <section className={styles.frame} aria-label={label} style={{ backgroundColor: surfaces.inspector }}>
      {header}
      <div className={styles.body}>
        {children}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </section>
  )
}

export interface PageScope {
  scope: 'all' | 'range'
  range: string
}

/** "All N pages" or "Only these pages" with a box for the range ("1-3, 5"). */
export function PageScopeField({ pageCount, value, onChange, error, disabled }: { pageCount: number; value: PageScope; onChange: (value: PageScope) => void; error?: string | null; disabled?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.scope}>
      <Segmented
        label="Pages"
        fill
        disabled={disabled}
        items={[
          { label: `All ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`, text: `All ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`, pressed: value.scope === 'all', onClick: () => onChange({ ...value, scope: 'all' }) },
          { label: 'Only these pages', text: 'Only these pages', pressed: value.scope === 'range', onClick: () => onChange({ ...value, scope: 'range' }) }
        ]}
      />
      {value.scope === 'range' && <Input size="small" aria-label="Page range" placeholder="1-3, 5" value={value.range} disabled={disabled} onChange={(_event, data) => onChange({ ...value, range: data.value })} />}
      {value.scope === 'range' && error && value.range !== '' && (
        <Text size={200} className={styles.problem} role="alert">
          {error}
        </Text>
      )}
    </div>
  )
}

/** One stamp out of a list: a select (for a strip) or a grid of buttons (for a panel). */
export function StampPicker({ stamps, value, onChange, variant = 'select', colourOf }: { stamps: readonly string[]; value: string; onChange: (stamp: string) => void; variant?: 'select' | 'grid'; colourOf?: (stamp: string) => string }): React.JSX.Element {
  const styles = useStyles()
  if (variant === 'grid') {
    return (
      <div className={styles.stamps} role="group" aria-label="Stamp">
        {stamps.map((name) => {
          const colour = colourOf?.(name)
          const on = name === value
          // Each choice is drawn as the stamp will look: its label in its colour, in a rounded box of the same colour.
          return (
            <Button
              key={name}
              className={mergeClasses(styles.stampTile, on && styles.stampTileOn)}
              size="small"
              appearance="subtle"
              aria-pressed={on}
              style={colour ? { color: colour, border: `2px solid ${colour}`, outlineColor: colour } : undefined}
              onClick={() => onChange(name)}
            >
              {name}
            </Button>
          )
        })}
      </div>
    )
  }
  return (
    <Select size="small" aria-label="Stamp" value={value} onChange={(_event, data) => onChange(data.value)}>
      {stamps.map((name) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </Select>
  )
}

export interface Choice {
  id: string
  title: string
  /** A line under the title. */
  description?: string
  /** What shows under the option while it is the chosen one (its own settings). */
  children?: React.ReactNode
}

/**
 * One choice from a few, each with a title and a line of explanation, and its own settings under it while it is the chosen one.
 * `describe` says when the description shows: always (Compress), or only for the chosen option (Export).
 */
export function ChoiceList({ choices, value, onChange, describe = 'always', disabled, label }: { choices: Choice[]; value: string; onChange: (id: string) => void; describe?: 'always' | 'chosen'; disabled?: boolean; label?: string }): React.JSX.Element {
  const styles = useStyles()
  return (
    <RadioGroup value={value} disabled={disabled} aria-label={label} onChange={(_event, data) => onChange(data.value)}>
      {choices.map((choice) => (
        <div key={choice.id} className={mergeClasses(styles.option, value === choice.id && styles.optionOn)}>
          <Radio value={choice.id} label={choice.title} />
          {choice.description && (describe === 'always' || value === choice.id) && (
            <Text size={200} className={styles.choiceText} block>
              {choice.description}
            </Text>
          )}
          {choice.children && value === choice.id && <div className={styles.choiceBody}>{choice.children}</div>}
        </div>
      ))}
    </RadioGroup>
  )
}

/** A checkbox with a line of explanation under it. */
export function CheckOption({ label, description, checked, onChange, disabled }: { label: string; description?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.choice}>
      <Checkbox checked={checked} disabled={disabled} label={label} onChange={(_event, data) => onChange(data.checked === true)} />
      {description && (
        <Text size={200} className={styles.choiceText} block>
          {description}
        </Text>
      )}
    </div>
  )
}
