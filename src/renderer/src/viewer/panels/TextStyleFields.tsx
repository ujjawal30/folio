import { Button, makeStyles, tokens, Tooltip } from '@fluentui/react-components'
import { Add16Regular, Subtract16Regular, TextBold20Regular, TextItalic20Regular, TextUnderline20Regular } from '@fluentui/react-icons'
import { ColorSwatches, NumberField, Segmented } from '../../ui/index'
import { FontPicker } from './FontPicker'

/** The colours offered for text, as 0xRRGGBB strings. */
export const TEXT_SWATCHES = ['#000000', '#7A7574', '#E81123', '#E3008C', '#8764B8', '#0078D4', '#107C10', '#FFFFFF']

const useStyles = makeStyles({
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  stepper: { display: 'inline-flex', alignItems: 'center', gap: '2px' },
  sizeBox: { width: '76px' }
})

/**
 * A type size in points with a smaller and a larger button (half a point below 12, a point above). Mouse down does not take
 * focus, so a selection of text on the page survives. \`value\` is null when the selection holds several sizes.
 */
export function FontSizeField({ value, onChange, disabled, commit = 'change' }: { value: number | null; onChange(size: number): void; disabled?: boolean; commit?: 'change' | 'blur' }): React.JSX.Element {
  const styles = useStyles()
  const step = (direction: 1 | -1): void => {
    if (value === null) return
    const by = value < 12 ? 0.5 : 1
    onChange(Math.min(400, Math.max(1, Math.round((value + direction * by) * 100) / 100)))
  }
  return (
    <div className={styles.stepper} role="group" aria-label="Font size">
      <Tooltip content="Decrease font size" relationship="label">
        <Button size="small" appearance="subtle" icon={<Subtract16Regular />} aria-label="Decrease font size" disabled={disabled || value === null} onMouseDown={(event) => event.preventDefault()} onClick={() => step(-1)} />
      </Tooltip>
      <NumberField className={styles.sizeBox} label="Font size" value={value} min={1} max={400} step={0.5} unit="pt" commit={commit} disabled={disabled} onChange={onChange} />
      <Tooltip content="Increase font size" relationship="label">
        <Button size="small" appearance="subtle" icon={<Add16Regular />} aria-label="Increase font size" disabled={disabled || value === null} onMouseDown={(event) => event.preventDefault()} onClick={() => step(1)} />
      </Tooltip>
    </div>
  )
}

/** The text style of a piece of text that is not being edited on the page (a header, a watermark, a stamp). */
export interface TextStyle {
  /** A family key: 'std:Helvetica' or 'sys:Calibri'. */
  family: string
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  /** '#RRGGBB'. */
  color: string
}

/**
 * The text-style block the stamping forms (Header and footer, Watermark, Bates, Stamp) share with the Edit panel: font, size,
 * bold, italic, underline and colour, built from the same pieces. `fonts: 'standard'` offers only the standard PDF fonts (what
 * those forms can draw today); `fields` leaves out the controls a form cannot honour yet. Put it inside a \`FormSection\`.
 */
export function TextStyleFields({
  value,
  onChange,
  fonts = 'standard',
  fields = { font: true, size: true, style: true, color: true },
  disabled
}: {
  value: TextStyle
  onChange(next: TextStyle): void
  fonts?: 'standard' | 'all'
  fields?: { font?: boolean; size?: boolean; style?: boolean; color?: boolean }
  disabled?: boolean
}): React.JSX.Element {
  const styles = useStyles()
  const set = (patch: Partial<TextStyle>): void => onChange({ ...value, ...patch })
  return (
    <>
      {fields.font && <FontPicker value={value.family} standardOnly={fonts === 'standard'} disabled={disabled} onPick={(family) => set({ family })} />}
      {(fields.size || fields.style) && (
        <div className={styles.row}>
          {fields.size && <FontSizeField value={value.size} disabled={disabled} onChange={(size) => set({ size })} />}
          {fields.style && (
            <Segmented
              label="Character style"
              disabled={disabled}
              items={[
                { label: 'Bold', icon: <TextBold20Regular />, pressed: value.bold, onClick: () => set({ bold: !value.bold }) },
                { label: 'Italic', icon: <TextItalic20Regular />, pressed: value.italic, onClick: () => set({ italic: !value.italic }) },
                { label: 'Underline', icon: <TextUnderline20Regular />, pressed: value.underline, onClick: () => set({ underline: !value.underline }) }
              ]}
            />
          )}
        </div>
      )}
      {fields.color && <ColorSwatches colors={TEXT_SWATCHES} value={value.color} label="Text color" itemLabel="Color" custom disabled={disabled} onChange={(color) => set({ color })} />}
    </>
  )
}
