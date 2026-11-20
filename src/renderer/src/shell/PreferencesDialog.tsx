import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  makeStyles,
  Radio,
  RadioGroup,
  Select,
  Text,
  tokens
} from '@fluentui/react-components'
import type { AccentSource, ThemeSource } from '@shared/ipc'
import { PAGE_UNITS, useMeasure, type PageUnit } from '../store/measure'
import { closePreferences, useSettings, usePreferencesDialog, type DefaultZoom } from '../store/preferences'
import { chooseAccentSource, chooseThemeSource, useAppearance } from '../theme/appearance'
import { FOLIO_ACCENT } from '../theme/brand'

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  accent: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3 },
  swatch: { width: '16px', height: '16px', borderRadius: tokens.borderRadiusCircular, border: `1px solid ${tokens.colorNeutralStroke1}` },
  muted: { color: tokens.colorNeutralForeground3 }
})

const UNIT_NAMES: Record<PageUnit, string> = { in: 'Inches', cm: 'Centimetres', mm: 'Millimetres', pt: 'Points' }

/** Preferences: how the window looks, which units to show, and how a document opens. */
export function PreferencesDialog(): React.JSX.Element {
  const styles = useStyles()
  const open = usePreferencesDialog((s) => s.open)
  const appearance = useAppearance((s) => s.appearance)
  const { themeSource, accentSource } = appearance
  const settings = useSettings((s) => s.settings)
  const change = useSettings((s) => s.set)
  const reset = useSettings((s) => s.reset)

  return (
    <Dialog open={open} onOpenChange={(_event, data) => !data.open && closePreferences()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Preferences</DialogTitle>
          <DialogContent className={styles.content}>
            <div className={styles.section}>
              <Text weight="semibold">Appearance</Text>
              <RadioGroup value={themeSource} onChange={(_event, data) => void chooseThemeSource(data.value as ThemeSource)}>
                <Radio value="system" label="Use my Windows setting" />
                <Radio value="light" label="Light" />
                <Radio value="dark" label="Dark" />
              </RadioGroup>
              <Text weight="semibold" style={{ marginTop: tokens.spacingVerticalS }}>
                Accent colour
              </Text>
              <RadioGroup value={accentSource} onChange={(_event, data) => void chooseAccentSource(data.value as AccentSource)}>
                <Radio
                  value="folio"
                  label={
                    <span className={styles.accent}>
                      <span className={styles.swatch} style={{ backgroundColor: FOLIO_ACCENT }} />
                      Folio orange
                    </span>
                  }
                />
                <Radio
                  value="system"
                  label={
                    <span className={styles.accent}>
                      <span className={styles.swatch} style={{ backgroundColor: appearance.accent }} />
                      Use my Windows accent colour
                    </span>
                  }
                />
              </RadioGroup>
            </div>

            <div className={styles.section}>
              <Text weight="semibold">Units</Text>
              <Field label="Page sizes and measuring" hint="Used for the page size shown on the page area, and as the page side of the Measure scale.">
                <Select
                  value={settings.units}
                  onChange={(_event, data) => {
                    const units = data.value as PageUnit
                    change({ units })
                    useMeasure.getState().setScale({ pageUnit: units })
                  }}
                >
                  {PAGE_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {UNIT_NAMES[unit]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className={styles.section}>
              <Text weight="semibold">When a document opens</Text>
              <Field label="Zoom">
                <Select value={settings.defaultZoom} onChange={(_event, data) => change({ defaultZoom: data.value as DefaultZoom })}>
                  <option value="fit-width">Fit to width</option>
                  <option value="fit-page">Zoom to page level</option>
                  <option value="actual">Actual size</option>
                </Select>
              </Field>
              <Field label="Page view">
                <Select value={settings.defaultLayout} onChange={(_event, data) => change({ defaultLayout: data.value as 'single' | 'two' })}>
                  <option value="single">Single page</option>
                  <option value="two">Two pages side by side</option>
                </Select>
              </Field>
              <Checkbox
                checked={settings.showSizeBadge}
                onChange={(_event, data) => change({ showSizeBadge: data.checked === true })}
                label="Show the page size at the bottom left"
              />
              <Text className={styles.muted} size={200}>
                These apply to documents opened from now on.
              </Text>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={reset}>
              Reset
            </Button>
            <Button appearance="primary" onClick={closePreferences}>
              Done
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
