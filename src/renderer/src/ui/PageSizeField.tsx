import { Field, Input, makeStyles, Select, tokens } from '@fluentui/react-components'
import {
  CUSTOM_UNITS,
  customProblem,
  PAGE_SIZE_GROUPS,
  PAGE_SIZE_PRESETS,
  presetLabel,
  resolvePageSize,
  type CustomUnit,
  type PageSizeChoice
} from '@shared/pageSizes'

const pointsPerUnit = (unit: CustomUnit): number => CUSTOM_UNITS.find((entry) => entry.id === unit)?.points ?? 72
// Enough places that a size converted back and forth stays put (A4 is 8.2677 in = 210 mm).
const PLACES: Record<CustomUnit, number> = { in: 4, mm: 2, cm: 3, pt: 2 }
const inUnit = (points: number, unit: CustomUnit): string => String(Number((points / pointsPerUnit(unit)).toFixed(PLACES[unit])))

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, width: '100%' },
  row: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.2fr)', gap: tokens.spacingHorizontalS }
})

interface PageSizeFieldProps {
  value: PageSizeChoice
  onChange: (next: PageSizeChoice) => void
  label?: string
  hint?: string
  disabled?: boolean
  /** Adds a choice where each page takes its picture's size (scans and images). */
  imageOption?: string
  /** Hides Portrait/Landscape (pictures turn the page themselves). */
  hideOrientation?: boolean
}

/** Paper size menu: standard sizes, a custom width and height, and optionally "same as the image". */
export function PageSizeField({ value, onChange, label = 'Page size', hint, disabled, imageOption, hideOrientation }: PageSizeFieldProps): React.JSX.Element {
  const styles = useStyles()
  const problem = customProblem(value)
  const set = (patch: Partial<PageSizeChoice>): void => onChange({ ...value, ...patch })
  const custom = value.id === 'custom'
  const showOrientation = !custom && value.id !== 'image' && !hideOrientation

  return (
    <div className={styles.root}>
      <Field label={label} hint={hint}>
        <Select value={value.id} disabled={disabled} onChange={(_event, data) => {
            // Choosing Custom starts from the size that was showing, so it can be adjusted.
            if (data.value === 'custom' && value.id !== 'custom') {
              const size = resolvePageSize(value)
              if (size && size !== 'image') return set({ id: 'custom', customWidth: inUnit(size.width, value.customUnit), customHeight: inUnit(size.height, value.customUnit) })
            }
            set({ id: data.value })
          }}>
          {PAGE_SIZE_GROUPS.map((group) => (
            <optgroup key={group} label={group}>
              {PAGE_SIZE_PRESETS.filter((entry) => entry.group === group).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {presetLabel(entry)}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="custom">Custom size…</option>
          {imageOption ? <option value="image">{imageOption}</option> : null}
        </Select>
      </Field>
      {showOrientation && (
        <Field label="Orientation">
          <Select value={value.landscape ? 'landscape' : 'portrait'} disabled={disabled} onChange={(_event, data) => set({ landscape: data.value === 'landscape' })}>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </Select>
        </Field>
      )}
      {custom && (
        <Field validationState={problem ? 'error' : 'none'} validationMessage={problem ?? undefined}>
          <div className={styles.row}>
            <Field label="Width">
              <Input value={value.customWidth} inputMode="decimal" disabled={disabled} onChange={(_event, data) => set({ customWidth: data.value })} />
            </Field>
            <Field label="Height">
              <Input value={value.customHeight} inputMode="decimal" disabled={disabled} onChange={(_event, data) => set({ customHeight: data.value })} />
            </Field>
            <Field label="Unit">
              <Select value={value.customUnit} disabled={disabled} onChange={(_event, data) => {
                // Keep the same page, shown in the new unit.
                const size = resolvePageSize(value)
                const next = data.value as CustomUnit
                if (size && size !== 'image') set({ customUnit: next, customWidth: inUnit(size.width, next), customHeight: inUnit(size.height, next) })
                else set({ customUnit: next })
              }}>
                {CUSTOM_UNITS.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Field>
      )}
    </div>
  )
}
