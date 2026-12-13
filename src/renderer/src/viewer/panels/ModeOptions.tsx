import { useState } from 'react'
import { Button, Input, makeStyles, Text, tokens } from '@fluentui/react-components'
import { Delete20Regular, Dismiss20Regular, ShieldCheckmark20Regular } from '@fluentui/react-icons'
import { deleteAnnotation, deleteAnnotations } from '../../store/edits'
import { useMarkup } from '../../store/markup'
import { restyleMarks } from '../../store/redaction'
import { openApplyDialog, orderedMarks, showMark } from '../../store/security'
import { RedactFindSection } from './SecurityForms'
import { useWorkspace } from '../../store/workspace'
import { finishPickingArea } from '../../store/signing'
import { EditContext } from './EditPanel'
import { FormPanel } from './FormPanel'
import { MeasureControls, SignHint } from '../ModeControls'
import { hasProperties, ToolProperties } from '../ToolProperties'
import { ActionButton, ActionGrid, ColorSwatches, FormSection, PropertyGrid, PropertyRow } from '../../ui/index'
import { REDACT_FILLS, useRedactSettings, type ToolMode } from '../markupTools'

const useStyles = makeStyles({
  hint: { color: tokens.colorNeutralForeground3 },
  markList: { display: 'flex', flexDirection: 'column', maxHeight: '180px', overflowY: 'auto' },
  markRow: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center' },
  markShow: { justifyContent: 'flex-start', minWidth: 0 }
})

/**
 * Review: the marks, one to go to or take away, and Apply redactions (marks remove nothing until they are applied). The banner above
 * the page opens this page and is hidden while it is showing.
 */
function RedactReview({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const selectedId = useMarkup((s) => s.docs[tabId]?.selectedId)
  useMarkup((s) => s.docs[tabId]) // the list follows the marks
  const settings = useRedactSettings((s) => s.settings)
  const setSettings = useRedactSettings((s) => s.set)
  const [overlay, setOverlay] = useState(settings.overlayText)
  const marks = orderedMarks(tabId)
  const count = marks.length
  const commitOverlay = (): void => {
    if (overlay === settings.overlayText) return
    setSettings({ overlayText: overlay })
    void restyleMarks(tabId, { overlayText: overlay })
  }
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
                <Button
                  className={styles.markShow}
                  appearance={mark.id === selectedId ? 'secondary' : 'transparent'}
                  size="small"
                  aria-current={mark.id === selectedId}
                  onClick={() => showMark(tabId, mark)}
                >
                  {nameOf(mark)}
                </Button>
                <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} aria-label={`Remove mark: ${nameOf(mark)}`} onClick={() => void deleteAnnotation(tabId, mark.pageIndex, mark)} />
              </div>
            ))}
          </div>
        )}
        <ActionGrid label="Marks" columns={1}>
          <ActionButton danger label="Apply redactions" icon={<ShieldCheckmark20Regular />} disabled={count === 0} onClick={() => openApplyDialog(tabId)} />
          {count > 1 && (
            <ActionButton
              label="Remove all marks"
              icon={<Delete20Regular />}
              onClick={() =>
                void deleteAnnotations(
                  tabId,
                  marks.map((mark) => ({ page: mark.pageIndex, annotation: mark })),
                  'Remove marks'
                )
              }
            />
          )}
        </ActionGrid>
      </FormSection>
      <FormSection title="Redaction" description="Applies to every mark, and to the ones you add." last>
        <PropertyGrid>
          <PropertyRow label="Fill" stacked>
            <ColorSwatches
              colors={REDACT_FILLS}
              value={settings.fill}
              label="Fill"
              onChange={(fill) => {
                setSettings({ fill })
                void restyleMarks(tabId, { fill })
              }}
            />
          </PropertyRow>
          <PropertyRow label="Overlay text" hint="Printed on the redacted area.">
            <Input
              size="small"
              aria-label="Overlay text"
              placeholder="For example [REDACTED]"
              value={overlay}
              onChange={(_event, data) => setOverlay(data.value)}
              onBlur={commitOverlay}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitOverlay()
              }}
            />
          </PropertyRow>
        </PropertyGrid>
      </FormSection>
    </>
  )
}

/**
 * Redacting. One page at a time, the one the toolbar is on: Mark text and Mark area (what to do, then how the mark looks), Find (the
 * search, then how the mark looks), or Review (the marks and Apply). The page is the armed tool, else `openForm`.
 */
function RedactOptions({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const tool = useWorkspace((s) => s.views[tabId]?.tool)
  const form = useWorkspace((s) => s.views[tabId]?.openForm)
  const page = tool === 'redact-text' ? 'text' : tool === 'redact-area' ? 'area' : form === 'redact-find' ? 'find' : 'review'
  if (page === 'review') return <RedactReview tabId={tabId} />
  return (
    <>
      {page === 'text' && (
        <FormSection title="How it works">
          <Text size={200} className={styles.hint}>
            Select words or lines on the page. Each selection is marked as soon as you let go. To mark by searching instead, choose Find text on the toolbar.
          </Text>
        </FormSection>
      )}
      {page === 'area' && (
        <FormSection title="How it works">
          <Text size={200} className={styles.hint}>
            Drag a rectangle on the page over what to remove. Use it for pictures, shapes and scanned text that can’t be selected.
          </Text>
        </FormSection>
      )}
      {page === 'find' && <RedactFindSection tabId={tabId} />}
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
