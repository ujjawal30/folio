import { Input, Text } from '@fluentui/react-components'
import { MODES } from '../commands/modes'
import { useWorkspace } from '../store/workspace'
import { CheckOption, ColorSwatches, FormSection, OpacityField, PanelFrame, PanelHeader, PropertyGrid, PropertyRow, SizeField, StampPicker } from '../ui/index'
import { entryIcon } from './modeEntries'
import { MeasureControls } from './ModeControls'
import { PALETTE, REDACT_FILLS, STAMPS, useRedactSettings, useStampChoice, useToolStyles, type StampName, type ToolId } from './markupTools'
import { propsOf, type PropKind } from './toolOptions'

/** The name of a page tool as the toolbar calls it. */
export function toolName(tool: ToolId): string {
  for (const mode of MODES) {
    for (const group of mode.groups) {
      for (const entry of group.entries) if (entry.kind === 'page-tool' && entry.tool === tool) return entry.label
    }
  }
  if (tool === 'redact-area') return 'Mark area'
  if (tool === 'redact-text') return 'Mark text'
  return tool
}

/** True when this tool has anything to set (and so the quick strip and the Inspector have something to show). */
export const hasProperties = (tool: ToolId): boolean => propsOf(tool).length > 0

/**
 * The properties of an armed tool, the one place they are drawn. The quick strip under the toolbar shows the few that matter
 * at a glance (colour or fill, the one size, the stamp); the Inspector shows all of them with their labels. Both read and
 * write the same stores (`useToolStyles`, `useRedactSettings`, `useStampChoice`), so what is chosen in one is what the other
 * shows.
 */
export function ToolProperties({ tool, last = true }: { tool: ToolId; layout?: 'panel'; /** False when more sections follow, so the last one keeps its divider. */ last?: boolean }): React.JSX.Element | null {
  const style = useToolStyles((s) => s.styles[tool])
  const setStyle = useToolStyles((s) => s.setStyle)
  const redact = useRedactSettings((s) => s.settings)
  const setRedact = useRedactSettings((s) => s.set)
  const stamp = useStampChoice((s) => s.stamp)
  const setStamp = useStampChoice((s) => s.setStamp)
  const props = propsOf(tool)
  if (props.length === 0) return null
  const has = (kind: PropKind): boolean => props.includes(kind)

  const colour = has('color') && <ColorSwatches colors={PALETTE} value={style.color} onChange={(color) => setStyle(tool, { color })} />
  const fill = has('fill') && <ColorSwatches colors={REDACT_FILLS} value={redact.fill} onChange={(value) => setRedact({ fill: value })} label="Fill" />
  const width = has('width') && <SizeField kind="line" value={style.width} onChange={(value) => setStyle(tool, { width: value })} />
  const text = has('textSize') && <SizeField kind="text" value={style.fontSize} onChange={(value) => setStyle(tool, { fontSize: value })} />
  const stampPicker = has('stamp') && <StampPicker stamps={STAMPS} value={stamp} onChange={(value) => setStamp(value as StampName)} />

  return (
    <>
      {(has('color') || has('opacity') || has('width') || has('textSize') || has('stamp')) && (
        <FormSection title="Appearance" last={last && !has('fill')}>
          <PropertyGrid>
            {has('color') && (
              <PropertyRow label="Color" stacked>
                {colour}
              </PropertyRow>
            )}
            {has('opacity') && (
              <PropertyRow label="Opacity">
                <OpacityField value={style.opacity} onChange={(opacity) => setStyle(tool, { opacity })} />
              </PropertyRow>
            )}
            {has('width') && <PropertyRow label="Line width">{width}</PropertyRow>}
            {has('textSize') && <PropertyRow label="Text size">{text}</PropertyRow>}
            {has('stamp') && <PropertyRow label="Stamp">{stampPicker}</PropertyRow>}
          </PropertyGrid>
        </FormSection>
      )}
      {has('fill') && (
        <FormSection title="Redaction" last={last}>
          <PropertyGrid>
            <PropertyRow label="Fill" stacked>
              {fill}
            </PropertyRow>
            {has('overlay') && (
              <PropertyRow label="Overlay text" hint="Printed on the redacted area.">
                <Input size="small" aria-label="Overlay text" placeholder="For example [REDACTED]" value={redact.overlayText} onChange={(_event, data) => setRedact({ overlayText: data.value })} />
              </PropertyRow>
            )}
          </PropertyGrid>
        </FormSection>
      )}
    </>
  )
}

/**
 * The armed tool's own settings inside a tool panel that is open for its mode (Fill & sign): its properties, if it has any, and
 * whether it stays selected. The same pieces the Inspector's page for an armed tool has.
 */
export function ArmedToolSettings({ tabId }: { tabId: string }): React.JSX.Element | null {
  const tool = useWorkspace((s) => {
    const v = s.views[tabId]
    return v && v.tool !== 'select' && !v.panTool && !v.areaTool ? v.tool : null
  })
  const pinTool = useWorkspace((s) => s.views[tabId]?.pinTool ?? false)
  const patchView = useWorkspace((s) => s.patchView)
  if (!tool) return null
  return (
    <>
      {hasProperties(tool) && <ToolProperties tool={tool} last={false} />}
      <FormSection title="Behavior" last={false}>
        <CheckOption label="Keep this tool selected" description="Stay on the tool after each use. Press Esc or V to stop." checked={pinTool} onChange={(checked) => patchView(tabId, { pinTool: checked })} />
      </FormSection>
    </>
  )
}

/**
 * The Inspector page for an armed tool: its properties, and for the measuring tools the scale. It shows when the Inspector is
 * open (from "More" on the quick strip, or the toolbar's Details button) and a tool with properties is armed.
 */
export function ToolPropertiesPanel({ tabId, tool, onClose }: { tabId: string; tool: ToolId; onClose: () => void }): React.JSX.Element {
  const measuring = tool.startsWith('measure-')
  const mode = useWorkspace((s) => s.views[tabId]?.mode)
  const pinTool = useWorkspace((s) => s.views[tabId]?.pinTool ?? false)
  const patchView = useWorkspace((s) => s.patchView)
  return (
    <PanelFrame header={<PanelHeader title={toolName(tool)} icon={entryIcon({ kind: 'page-tool', tool, mode: 'comment', label: toolName(tool) })} onClose={onClose} />} label={`${toolName(tool)} properties`}>
      <div data-inspector="tool">
        <ToolProperties tool={tool} last={false} />
        <FormSection title="Behavior" last={!measuring && mode !== 'measure'}>
          <CheckOption label="Keep this tool selected" description="Stay on the tool after each use. Press Esc or V to stop." checked={pinTool} onChange={(checked) => patchView(tabId, { pinTool: checked })} />
        </FormSection>
        {(measuring || mode === 'measure') && (
          <FormSection title="Scale" last>
            <MeasureControls tabId={tabId} />
          </FormSection>
        )}
        {propsOf(tool).length === 0 && (
          <FormSection last>
            <Text size={200}>This tool has no properties to change.</Text>
          </FormSection>
        )}
      </div>
    </PanelFrame>
  )
}
