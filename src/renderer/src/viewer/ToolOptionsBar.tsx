import { Button, makeStyles, mergeClasses, Select, Slider, Text, ToggleButton, tokens, Tooltip } from '@fluentui/react-components'
import { Pin20Filled, Pin20Regular } from '@fluentui/react-icons'
import { MODES } from '../commands/modes'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { PALETTE, STAMPS, useStampChoice, useToolStyles, type ToolId, type ToolMode } from './markupTools'
import { COLOR_TOOLS, FONT_SIZES, SIZED_TOOLS, TEXT_TOOLS, WIDTHS } from './toolOptions'
import { pickViewTool } from './toolActions'

/** The modes in which a page tool can be picked (the same ones the quick palette showed options for). */
const PICK_MODES: ToolMode[] = ['view', 'comment', 'fillsign', 'form']

/** Tools whose ink can be made see-through. */
const OPACITY_TOOLS: ToolId[] = ['highlight', 'pen', 'rectangle', 'ellipse', 'line', 'arrow']

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    height: '40px',
    flexShrink: 0,
    boxSizing: 'border-box',
    padding: `0 ${tokens.spacingHorizontalM}`,
    backgroundColor: surfaces.chrome,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  name: { fontWeight: tokens.fontWeightSemibold, whiteSpace: 'nowrap' },
  group: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  swatch: { width: '20px', height: '20px', padding: 0, borderRadius: '50%', border: `1px solid ${tokens.colorNeutralStroke1}`, cursor: 'pointer' },
  swatchOn: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '1px' },
  slider: { width: '110px' },
  spacer: { flex: 1 },
  label: { color: tokens.colorNeutralForeground3 }
})

/** The name of a page tool as the toolbar calls it. */
function toolName(tool: ToolId): string {
  for (const mode of MODES) {
    for (const group of mode.groups) {
      for (const entry of group.entries) if (entry.kind === 'page-tool' && entry.tool === tool) return entry.label
    }
  }
  return tool
}

/**
 * The row under the toolbar while a drawing, markup or fill-in tool is armed: its colour, see-through amount, line
 * thickness, text size or stamp, a pin to keep the tool armed, and Done. It is the options strip of the quick palette
 * moved out of the way of the page. Modes whose options are bigger (Redact, Measure, Edit text, Prepare a form) keep
 * them in the tool panel until the Inspector (phase R4) takes them.
 */
export function ToolOptionsBar({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)
  const toolStyles = useToolStyles((s) => s.styles)
  const setStyle = useToolStyles((s) => s.setStyle)
  const stamp = useStampChoice((s) => s.stamp)
  const setStamp = useStampChoice((s) => s.setStamp)
  if (!view) return null

  const tool = view.tool
  const hasStyle = COLOR_TOOLS.includes(tool) || SIZED_TOOLS.includes(tool) || TEXT_TOOLS.includes(tool) || tool === 'stamp'
  const showing = PICK_MODES.includes(view.mode) && tool !== 'select' && !view.panTool && !view.areaTool && (hasStyle || view.mode !== 'form')
  if (!showing) return null

  const style = toolStyles[tool]
  const keepFocus = (event: React.MouseEvent): void => event.preventDefault()

  return (
    <div className={styles.bar} role="toolbar" aria-label="Tool options" data-frame="tool-options">
      <Text className={styles.name}>{toolName(tool)}</Text>
      {COLOR_TOOLS.includes(tool) && (
        <div className={styles.group} role="group" aria-label="Colour">
          {PALETTE.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Colour ${swatch}`}
              aria-pressed={style.color.toLowerCase() === swatch.toLowerCase()}
              className={mergeClasses(styles.swatch, style.color.toLowerCase() === swatch.toLowerCase() && styles.swatchOn)}
              style={{ backgroundColor: swatch }}
              onMouseDown={keepFocus}
              onClick={() => setStyle(tool, { color: swatch })}
            />
          ))}
        </div>
      )}
      {OPACITY_TOOLS.includes(tool) && (
        <div className={styles.group}>
          <Text size={200} className={styles.label}>
            Opacity
          </Text>
          <Slider
            className={styles.slider}
            size="small"
            min={10}
            max={100}
            step={5}
            value={Math.round(style.opacity * 100)}
            aria-label="Opacity"
            onChange={(_event, data) => setStyle(tool, { opacity: data.value / 100 })}
          />
          <Text size={200}>{Math.round(style.opacity * 100)}%</Text>
        </div>
      )}
      {SIZED_TOOLS.includes(tool) && (
        <div className={styles.group}>
          <Text size={200} className={styles.label}>
            Thickness
          </Text>
          <Select size="small" aria-label="Line thickness" value={String(style.width)} onChange={(_event, data) => setStyle(tool, { width: Number(data.value) })}>
            {WIDTHS.map((width) => (
              <option key={width} value={width}>
                {width} pt
              </option>
            ))}
          </Select>
        </div>
      )}
      {TEXT_TOOLS.includes(tool) && (
        <div className={styles.group}>
          <Text size={200} className={styles.label}>
            Text size
          </Text>
          <Select size="small" aria-label="Font size" value={String(style.fontSize)} onChange={(_event, data) => setStyle(tool, { fontSize: Number(data.value) })}>
            {FONT_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} pt
              </option>
            ))}
          </Select>
        </div>
      )}
      {tool === 'stamp' && (
        <div className={styles.group}>
          <Text size={200} className={styles.label}>
            Stamp
          </Text>
          <Select size="small" aria-label="Stamp" value={stamp} onChange={(_event, data) => setStamp(data.value as (typeof STAMPS)[number])}>
            {STAMPS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div className={styles.spacer} />
      <Tooltip content={view.pinTool ? 'The tool stays selected. Click to go back to Select after each use.' : 'Keep this tool selected'} relationship="label">
        <ToggleButton size="small" appearance="subtle" checked={view.pinTool} icon={view.pinTool ? <Pin20Filled /> : <Pin20Regular />} aria-label="Keep this tool selected" onClick={() => patchView(tabId, { pinTool: !view.pinTool })}>
          Keep selected
        </ToggleButton>
      </Tooltip>
      <Button size="small" onClick={() => pickViewTool(tabId, 'select')}>
        Done
      </Button>
    </div>
  )
}
