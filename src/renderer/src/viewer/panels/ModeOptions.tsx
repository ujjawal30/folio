import { Button, Input, makeStyles, mergeClasses, Select, Text, tokens } from '@fluentui/react-components'
import {
  Cursor20Regular,
  Delete20Regular,
  Highlight20Regular,
  Square20Regular
} from '@fluentui/react-icons'
import { useWorkspace } from '../../store/workspace'
import { finishPickingArea } from '../../store/signing'
import { commitText } from '../../store/textedit'
import { EditContext } from './EditPanel'
import { FormPanel } from './FormPanel'
import { MeasureControls, SignHint } from '../ModeControls'
import { PALETTE, REDACT_FILLS, useRedactSettings, useToolStyles, type ToolId, type ToolMode } from '../markupTools'
import { applyTextRedaction } from '../selectionMarkup'
import { FONT_SIZES, WIDTHS } from '../toolOptions'
import { surfaces } from '../../theme/surfaces'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalM}`,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  title: { color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  tool: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  toolOn: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
  swatches: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  swatch: { width: '20px', height: '20px', padding: 0, border: `1px solid ${tokens.colorNeutralStroke1}`, cursor: 'pointer' },
  round: { borderRadius: '50%' },
  square: { borderRadius: tokens.borderRadiusSmall },
  swatchActive: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '1px' },
  label: { color: tokens.colorNeutralForeground3 },
  two: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: tokens.spacingHorizontalS },
  done: { alignSelf: 'flex-start' }
})

interface ToolDef {
  id: ToolId
  label: string
  title: string
  icon: React.ReactElement
}

const REDACT_TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select a mark', title: 'Select a mark to move or delete it', icon: <Cursor20Regular /> },
  { id: 'redact-text', label: 'Mark text', title: 'Select text to mark it for redaction', icon: <Highlight20Regular /> },
  { id: 'redact-area', label: 'Mark area', title: 'Drag a rectangle over anything to mark it', icon: <Square20Regular /> }
]

const MEASURE_TOOLS: ToolDef[] = [{ id: 'select', label: 'Select', title: 'Select a measurement to move or delete it', icon: <Cursor20Regular /> }]

function ToolRows({ tabId, tools }: { tabId: string; tools: ToolDef[] }): React.JSX.Element {
  const styles = useStyles()
  const tool = useWorkspace((s) => s.views[tabId]?.tool ?? 'select')
  const patchView = useWorkspace((s) => s.patchView)
  return (
    <div role="group" aria-label="Tools">
      {tools.map((def) => (
        <button
          key={def.id}
          type="button"
          title={def.title}
          aria-pressed={tool === def.id}
          className={mergeClasses(styles.tool, tool === def.id && styles.toolOn)}
          // Keep the page's text selection, which "Mark text" acts on.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            patchView(tabId, { tool: def.id })
            if (def.id === 'redact-text') void applyTextRedaction(tabId)
          }}
        >
          {def.icon}
          {def.label}
        </button>
      ))}
    </div>
  )
}

function RedactOptions(): React.JSX.Element {
  const styles = useStyles()
  const settings = useRedactSettings((s) => s.settings)
  const set = useRedactSettings((s) => s.set)
  return (
    <>
      <Text className={styles.label} size={200}>
        Fill
      </Text>
      <div className={styles.swatches}>
        {REDACT_FILLS.map((fill) => (
          <button
            key={fill}
            type="button"
            aria-label={`Fill ${fill}`}
            className={mergeClasses(styles.swatch, styles.square, settings.fill.toLowerCase() === fill.toLowerCase() && styles.swatchActive)}
            style={{ backgroundColor: fill }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => set({ fill })}
          />
        ))}
      </div>
      <Input size="small" aria-label="Overlay text" placeholder="Overlay text, e.g. [REDACTED]" value={settings.overlayText} onChange={(_event, data) => set({ overlayText: data.value })} />
    </>
  )
}

/** Colour, line width and text size of the measurement tools. */
function MeasureStyle({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const tool = useWorkspace((s) => s.views[tabId]?.tool ?? 'select')
  const style = useToolStyles((s) => s.styles[tool])
  const setStyle = useToolStyles((s) => s.setStyle)
  if (!tool.startsWith('measure-') || tool === 'measure-calibrate') return null
  return (
    <>
      <div className={styles.swatches}>
        {PALETTE.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={`Colour ${swatch}`}
            className={mergeClasses(styles.swatch, styles.round, style.color.toLowerCase() === swatch.toLowerCase() && styles.swatchActive)}
            style={{ backgroundColor: swatch }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setStyle(tool, { color: swatch })}
          />
        ))}
      </div>
      <div className={styles.two}>
        <Select size="small" aria-label="Line width" value={String(style.width)} onChange={(_event, data) => setStyle(tool, { width: Number(data.value) })}>
          {WIDTHS.map((width) => (
            <option key={width} value={width}>
              {width} pt
            </option>
          ))}
        </Select>
        <Select size="small" aria-label="Font size" value={String(style.fontSize)} onChange={(_event, data) => setStyle(tool, { fontSize: Number(data.value) })}>
          {FONT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} pt
            </option>
          ))}
        </Select>
      </div>
    </>
  )
}

const TITLES: Partial<Record<ToolMode, string>> = {
  redact: 'MARKING',
  measure: 'MEASURING',
  edit: 'EDIT TEXT',
  form: 'FORM FIELDS',
  sign: 'DIGITAL SIGNATURE'
}

/**
 * The options of a mode that lives in a tool's left panel (Redact, Measure, Edit text, Prepare a form, signing):
 * the tools to pick, their settings, how to use them and a Done button. It shows only while that mode is on.
 */
export function ModeOptions({ tabId, mode }: { tabId: string; mode: ToolMode }): React.JSX.Element {
  const styles = useStyles()
  const patchView = useWorkspace((s) => s.patchView)
  const done = (): void => {
    if (mode === 'sign') finishPickingArea(null)
    else if (mode === 'edit') void commitText().then(() => patchView(tabId, { mode: 'view', tool: 'select' }))
    else patchView(tabId, { mode: 'view', tool: 'select' })
  }
  // Prepare a form has a layout of its own (Acrobat's), with no Done button: the panel's close button ends it.
  if (mode === 'form') return <FormPanel tabId={tabId} />
  // Edit has no title or Done button of its own: it shows what the selection can be given, and the panel's close button ends it.
  if (mode === 'edit') return <EditContext />
  return (
    <div className={styles.root} data-edit-panel role="group" aria-label={`${TITLES[mode] ?? 'Options'} options`}>
      <Text className={styles.title} size={200} weight="semibold">
        {TITLES[mode]}
      </Text>
      {mode === 'redact' && (
        <>
          <ToolRows tabId={tabId} tools={REDACT_TOOLS} />
          <RedactOptions />
        </>
      )}
      {mode === 'measure' && (
        <>
          <ToolRows tabId={tabId} tools={MEASURE_TOOLS} />
          <MeasureStyle tabId={tabId} />
          <MeasureControls tabId={tabId} />
        </>
      )}
      {mode === 'sign' && <SignHint />}
      <Button className={styles.done} size="small" appearance="outline" onClick={done}>
        {mode === 'sign' ? 'Cancel' : 'Done'}
      </Button>
    </div>
  )
}
