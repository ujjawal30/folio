import { Button, makeStyles, Text, tokens } from '@fluentui/react-components'
import { Delete20Regular, Dismiss20Regular, ShieldCheckmark20Regular } from '@fluentui/react-icons'
import { deleteAnnotation, deleteAnnotations } from '../../store/edits'
import { useMarkup } from '../../store/markup'
import { openApplyDialog, redactionMarks } from '../../store/security'
import { useWorkspace } from '../../store/workspace'
import { finishPickingArea } from '../../store/signing'
import { EditContext } from './EditPanel'
import { FormPanel } from './FormPanel'
import { MeasureControls, SignHint } from '../ModeControls'
import { hasProperties, ToolProperties } from '../ToolProperties'
import { ActionButton, ActionGrid, FormSection } from '../../ui/index'
import type { ToolMode } from '../markupTools'

const useStyles = makeStyles({
  hint: { color: tokens.colorNeutralForeground3 },
  markList: { display: 'flex', flexDirection: 'column', maxHeight: '180px', overflowY: 'auto' },
  markRow: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center' },
  markShow: { justifyContent: 'flex-start', minWidth: 0 }
})

/**
 * Redacting: where the marks stand and the next step (marks remove nothing until they are applied), then the fill and overlay
 * text the next mark will have. The button names its result and is the same step as the toolbar's Apply redactions.
 */
function RedactOptions({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  useMarkup((s) => s.docs[tabId]) // the count follows the marks
  const marks = redactionMarks(tabId)
  const count = marks.length
  const nameOf = (mark: (typeof marks)[number]): string => {
    const onPage = marks.filter((other) => other.pageIndex === mark.pageIndex)
    return onPage.length > 1 ? `Page ${mark.pageIndex + 1}, mark ${onPage.indexOf(mark) + 1}` : `Page ${mark.pageIndex + 1}`
  }
  return (
    <>
      <FormSection title="Marks">
        <Text size={200} className={styles.hint}>
          {count === 0
            ? 'Nothing is marked for redaction yet. Select text or draw an area to mark it. Nothing is removed until you apply the redactions.'
            : `${count} ${count === 1 ? 'mark is' : 'marks are'} ready. Nothing is removed until you apply the redactions.`}
        </Text>
        {count > 0 && (
          <div className={styles.markList} role="list" aria-label="Redaction marks">
            {marks.map((mark) => (
              <div key={mark.id} role="listitem" className={styles.markRow}>
                <Button className={styles.markShow} appearance="transparent" size="small" onClick={() => useWorkspace.getState().scrollToPage(tabId, mark.pageIndex, mark.rect.origin.y)}>
                  {nameOf(mark)}
                </Button>
                <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} aria-label={`Remove mark: ${nameOf(mark)}`} onClick={() => void deleteAnnotation(tabId, mark.pageIndex, mark)} />
              </div>
            ))}
          </div>
        )}
        <ActionGrid label="Marks" columns={1}>
          <ActionButton danger label={count === 0 ? 'Remove marked content' : `Apply ${count} ${count === 1 ? 'redaction' : 'redactions'}`} icon={<ShieldCheckmark20Regular />} disabled={count === 0} onClick={() => openApplyDialog(tabId)} />
          {count > 1 && <ActionButton label="Remove all marks" icon={<Delete20Regular />} onClick={() => void deleteAnnotations(tabId, marks.map((mark) => ({ page: mark.pageIndex, annotation: mark })), 'Remove marks')} />}
        </ActionGrid>
      </FormSection>
      <ToolProperties tool="redact-area" layout="panel" />
    </>
  )
}

/** Measuring: the armed tool's properties (when one is armed) and the scale, which is the tool's own section. */
function MeasureOptions({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const tool = useWorkspace((s) => s.views[tabId]?.tool ?? 'select')
  return (
    <>
      {hasProperties(tool) ? (
        <ToolProperties tool={tool} layout="panel" />
      ) : (
        <FormSection title="Appearance">
          <Text size={200} className={styles.hint}>
            Choose Distance, Perimeter or Area on the toolbar to set how the next measurement looks.
          </Text>
        </FormSection>
      )}
      <FormSection title="Scale" last>
        <MeasureControls tabId={tabId} />
      </FormSection>
    </>
  )
}

/**
 * The options of a mode that lives in a tool's panel (Redact, Measure, Edit text, Prepare a form, signing). They are the
 * properties of the tool, drawn by the same component the quick strip and the Inspector use; the tools themselves are on the
 * toolbar and there is no Done here (Esc, V, the Select button or closing the panel ends the mode). Signing is a single step
 * with its own Cancel.
 */
export function ModeOptions({ tabId, mode }: { tabId: string; mode: ToolMode }): React.JSX.Element | null {
  // Prepare a form has a layout of its own (Acrobat's), with no Done button: the panel's close button ends it.
  if (mode === 'form') return <FormPanel tabId={tabId} />
  // Edit has no title or Done button of its own: it shows what the selection can be given, and the panel's close button ends it.
  if (mode === 'edit') return <EditContext />
  if (mode === 'redact') return <RedactOptions tabId={tabId} />
  if (mode === 'measure') return <MeasureOptions tabId={tabId} />
  if (mode === 'sign') {
    return (
      <FormSection title="Digital signature" last>
        <SignHint />
        <ActionGrid label="Digital signature" columns={1}>
          <ActionButton label="Cancel" icon={<Dismiss20Regular />} onClick={() => finishPickingArea(null)} />
        </ActionGrid>
      </FormSection>
    )
  }
  return null
}
