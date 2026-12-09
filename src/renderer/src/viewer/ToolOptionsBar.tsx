import { Button, makeStyles, Text, ToggleButton, tokens, Tooltip } from '@fluentui/react-components'
import { Pin20Filled, Pin20Regular } from '@fluentui/react-icons'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { hasProperties, ToolProperties, toolName } from './ToolProperties'
import { REDACT_TOOLS } from './toolOptions'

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
  spacer: { flex: 1 }
})

/**
 * The quick strip under the toolbar while a tool with properties is armed: its name, the colour (or the fill), the one size
 * that matters, the stamp, then More (the rest, in the Inspector) and a pin that keeps the tool armed. It is drawn from the
 * same data and the same component as the Inspector's properties, and it shows for every armed tool by one rule: the tool has
 * properties. Leaving a tool is Esc, V, the Select button or choosing the tool again; there is no Done.
 */
export function ToolOptionsBar({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)
  if (!view) return null

  const tool = view.tool
  if (tool === 'select' || view.panTool || view.areaTool || !hasProperties(tool)) return null

  // When the dock already shows this tool's properties (the Inspector's armed-tool page, the Redact panel, the Measure panel) the
  // strip does not draw them a second time: it keeps the name and the pin.
  const inDock = (view.inspectorOpen && !view.leftPanel) || (view.leftPanel === 'redact' && REDACT_TOOLS.includes(tool)) || (view.leftPanel === 'measure' && tool.startsWith('measure-'))

  return (
    <div className={styles.bar} role="toolbar" aria-label="Tool options" data-frame="tool-options">
      <Text className={styles.name}>{toolName(tool)}</Text>
      {!inDock && <ToolProperties tool={tool} layout="strip" />}
      <div className={styles.spacer} />
      {!view.inspectorOpen && !view.leftPanel && (
        <Tooltip content="Show all settings for this tool in the side panel" relationship="label">
          <Button size="small" appearance="subtle" onClick={() => patchView(tabId, { inspectorOpen: true })}>
            More options
          </Button>
        </Tooltip>
      )}
      <Tooltip content={view.pinTool ? 'Tool stays selected. Click to return to Select after each use.' : 'Keep this tool selected'} relationship="label">
        <ToggleButton size="small" appearance="subtle" checked={view.pinTool} icon={view.pinTool ? <Pin20Filled /> : <Pin20Regular />} aria-label="Keep this tool selected" onClick={() => patchView(tabId, { pinTool: !view.pinTool })}>
          Keep selected
        </ToggleButton>
      </Tooltip>
    </div>
  )
}
