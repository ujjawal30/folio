import { useEffect, useState } from 'react'
import { Button, Field, Input, makeStyles, Select, Text, tokens } from '@fluentui/react-components'
import { Ruler20Regular } from '@fluentui/react-icons'
import { useFormAuthor } from '../store/formauthor'
import {
  calibratedScale,
  formatNumber,
  PAGE_UNITS,
  useMeasure,
  WORLD_UNITS,
  type PageUnit,
  type WorldUnit
} from '../store/measure'
import { useWorkspace } from '../store/workspace'
import { ActionButton, ActionGrid, PropertyGrid, PropertyRow } from '../ui/index'

const useStyles = makeStyles({
  hint: { color: tokens.colorNeutralForeground2 },
  stack: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  pair: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 96px', gap: tokens.spacingHorizontalXS, alignItems: 'center' },
  actions: { display: 'flex', gap: tokens.spacingHorizontalXS },
  subheading: { color: tokens.colorNeutralForeground2 }
})

export function EditHint(): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text className={styles.hint} size={200}>
      Click a block of text to edit it. Drag the block, or the edges of its frame, to move it, and the side handles to change its width (the text re-wraps). The corner handles make the text bigger or smaller, and the round handle above turns it. Enter starts a new line; clicking elsewhere or Ctrl+Enter finishes, and Esc cancels. Emptying the box deletes the text. The font itself, when it is not installed here, is replaced.
    </Text>
  )
}

export function SignHint(): React.JSX.Element {
  const styles = useStyles()
  return (
    <Text className={styles.hint} size={200}>
      Drag a rectangle where the signature should appear on the page. Choose Cancel to go back without one.
    </Text>
  )
}

/** The radio group new radio buttons join, and a reminder of how fields are placed. */
export function FormControls(): React.JSX.Element {
  const styles = useStyles()
  const group = useFormAuthor((s) => s.radioGroup)
  return (
    <div className={styles.stack}>
      <Field label="New radio buttons join">
        <Input size="small" aria-label="Radio group name" value={group} onChange={(_event, data) => useFormAuthor.setState({ radioGroup: data.value })} />
      </Field>
      <Text className={styles.hint} size={200}>
        Drag on the page to place a field (or click for a standard size). Select a field to change it.
      </Text>
    </div>
  )
}

const HINTS: Record<string, string> = {
  select: 'Select a measurement to move or delete it.',
  'measure-distance': 'Drag from one point to another. Hold Shift for a straight 45° line.',
  'measure-perimeter': 'Click each corner, then double-click or press Enter to finish (Backspace undoes a corner, Esc cancels).',
  'measure-area': 'Click each corner, then double-click or press Enter to finish (Backspace undoes a corner, Esc cancels).',
  'measure-calibrate': 'Drag along something whose real length you know.'
}

/** Parses what was typed in a number box; null when it is not a number above zero. */
const positive = (text: string): number | null => {
  const value = Number(text.replace(',', '.'))
  return Number.isFinite(value) && value > 0 ? value : null
}

/** The scale measurements use, a way to set it from a known length, and how the current tool is used. */
export function MeasureControls({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const scale = useMeasure((s) => s.scale)
  const calibration = useMeasure((s) => s.calibration)
  const setScale = useMeasure((s) => s.setScale)
  const setCalibration = useMeasure((s) => s.setCalibration)
  const tool = useWorkspace((s) => s.views[tabId]?.tool ?? 'select')
  const patchView = useWorkspace((s) => s.patchView)

  const [pageText, setPageText] = useState(String(scale.pageValue))
  const [worldText, setWorldText] = useState(String(Number(scale.worldValue.toFixed(4))))
  const [knownText, setKnownText] = useState('')
  const [knownUnit, setKnownUnit] = useState<WorldUnit>(scale.worldUnit)

  // A new scale from outside (calibration, or the saved one loading) shows in the boxes.
  useEffect(() => {
    // What is being typed stays as typed ("2." is still on its way to "2.5") while it means the same number.
    setPageText((text) => (positive(text) === scale.pageValue ? text : String(scale.pageValue)))
    setWorldText((text) => (positive(text) === scale.worldValue ? text : String(Number(scale.worldValue.toFixed(4)))))
  }, [scale])

  const known = positive(knownText)
  const applyCalibration = (): void => {
    if (!calibration || known === null) return
    const next = calibratedScale(calibration.points, known, knownUnit)
    if (next) {
      setScale(next)
      setCalibration(null)
      setKnownText('')
      patchView(tabId, { tool: 'measure-distance' })
    }
  }

  return (
    <div className={styles.stack}>
      <PropertyGrid>
        <PropertyRow label="On the page">
          <div className={styles.pair}>
            <Input
              size="small"
              aria-label="Length on the page"
              value={pageText}
              onChange={(_event, data) => {
                setPageText(data.value)
                const value = positive(data.value)
                if (value !== null) setScale({ pageValue: value })
              }}
            />
            <Select size="small" aria-label="Page unit" value={scale.pageUnit} onChange={(_event, data) => setScale({ pageUnit: data.value as PageUnit })}>
              {PAGE_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </Select>
          </div>
        </PropertyRow>
        <PropertyRow label="In real life">
          <div className={styles.pair}>
            <Input
              size="small"
              aria-label="Real length"
              value={worldText}
              onChange={(_event, data) => {
                setWorldText(data.value)
                const value = positive(data.value)
                if (value !== null) setScale({ worldValue: value })
              }}
            />
            <Select size="small" aria-label="Real unit" value={scale.worldUnit} onChange={(_event, data) => setScale({ worldUnit: data.value as WorldUnit })}>
              {WORLD_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </Select>
          </div>
        </PropertyRow>
      </PropertyGrid>

      {calibration ? (
        <div className={styles.stack}>
          <Text size={200} weight="semibold" className={styles.subheading}>{`That line is ${formatNumber(calibration.points / 72)} in on the page. How long is it really?`}</Text>
          <div className={styles.stack}>
            <div className={styles.pair}>
              <Input
                size="small"
                autoFocus
                aria-label="Real length of the drawn line"
                value={knownText}
                onChange={(_event, data) => setKnownText(data.value)}
                onKeyDown={(event) => {
                  event.stopPropagation()
                  if (event.key === 'Enter') applyCalibration()
                  else if (event.key === 'Escape') setCalibration(null)
                }}
              />
              <Select size="small" aria-label="Unit of the drawn line" value={knownUnit} onChange={(_event, data) => setKnownUnit(data.value as WorldUnit)}>
                {WORLD_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </Select>
            </div>
            <div className={styles.actions}>
              <Button size="small" appearance="primary" disabled={known === null} onClick={applyCalibration}>
                Set scale
              </Button>
              <Button size="small" appearance="subtle" onClick={() => setCalibration(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <ActionGrid label="Set the scale" columns={1}>
          <ActionButton label="Set from a known length" icon={<Ruler20Regular />} onClick={() => patchView(tabId, { tool: 'measure-calibrate' })} />
        </ActionGrid>
      )}
      {!calibration && (
        <Text className={styles.hint} size={200}>
          {HINTS[tool] ?? HINTS.select}
        </Text>
      )}
    </div>
  )
}
