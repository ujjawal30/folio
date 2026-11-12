import { makeStyles, mergeClasses, Text, tokens, Tooltip } from '@fluentui/react-components'
import { Checkmark20Regular, Circle20Filled, Dismiss20Regular, RectangleLandscape20Regular, Subtract20Regular, TextField20Regular } from '@fluentui/react-icons'
import { enterTool } from '../../store/actions'
import { documentHasFields, useMarkup } from '../../store/markup'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import type { ToolId } from '../markupTools'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM} 0` },
  title: { color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalXS },
  tool: {
    width: '36px',
    height: '36px',
    display: 'grid',
    placeItems: 'center',
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed },
    ':disabled': { color: tokens.colorNeutralForegroundDisabled, cursor: 'default', backgroundColor: 'transparent' }
  },
  on: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1 },
  note: { color: tokens.colorNeutralForeground3 }
})

/** Acrobat's order: text, cross, check, dot, rectangle, line. */
const TOOLS: { id: ToolId; label: string; icon: React.ReactElement }[] = [
  { id: 'fs-text', label: 'Add text', icon: <TextField20Regular /> },
  { id: 'fs-cross', label: 'Add a cross', icon: <Dismiss20Regular /> },
  { id: 'fs-check', label: 'Add a check mark', icon: <Checkmark20Regular /> },
  { id: 'fs-dot', label: 'Add a dot', icon: <Circle20Filled style={{ width: 10, height: 10 }} /> },
  { id: 'fs-rect', label: 'Add a rectangle', icon: <RectangleLandscape20Regular /> },
  { id: 'fs-line', label: 'Add a line', icon: <Subtract20Regular /> }
]

/**
 * The Fill & Sign tools of the E-Sign panel. Choosing one turns Fill & Sign on with that tool, which the floating toolbar then
 * shows. A PDF that has form fields is filled in through its fields, so the tools are off for it.
 */
export function FillSignTools({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const hasFields = useMarkup((s) => documentHasFields(s.docs[tabId]))
  const active = view?.mode === 'fillsign' ? view.tool : null

  return (
    <div className={styles.root} role="group" aria-label="Fill and sign tools">
      <Text className={styles.title} size={200} weight="semibold">
        FILL AND SIGN YOURSELF
      </Text>
      <div className={styles.row}>
        {TOOLS.map((tool) => (
          <Tooltip key={tool.id} content={tool.label} relationship="label">
            <button
              type="button"
              className={mergeClasses(styles.tool, active === tool.id && styles.on)}
              aria-label={tool.label}
              aria-pressed={active === tool.id}
              disabled={hasFields}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => (active === tool.id ? useWorkspace.getState().patchView(tabId, { mode: 'view', tool: 'select' }) : enterTool(tabId, 'fillsign', tool.id))}
            >
              {tool.icon}
            </button>
          </Tooltip>
        ))}
      </div>
      {hasFields && (
        <Text className={styles.note} size={200}>
          This PDF has form fields. Fill them in directly; these tools are for PDFs without fields.
        </Text>
      )}
    </div>
  )
}
