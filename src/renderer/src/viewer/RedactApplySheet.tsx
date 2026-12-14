import { useState } from 'react'
import { Button, Text, tokens } from '@fluentui/react-components'
import { useMarkup } from '../store/markup'
import { applyRedactionsTab, closeApplyDialog, redactionMarks, useApplyRequest } from '../store/security'
import { useWorkspace } from '../store/workspace'
import { CheckOption, InfoBar, Sheet } from '../ui/index'
import { DEFAULT_HIDDEN } from './panels/securityRows'
import { plural } from './panels/TaskForm'

/**
 * Apply redactions: the one confirmation before marked content is permanently removed. It names what will go (marks and pages),
 * says what can still be undone, and offers to remove hidden information in the same step.
 */
export function RedactApplySheet({ tabId }: { tabId: string }): React.JSX.Element | null {
  const requested = useApplyRequest((s) => s.tabId === tabId)
  const busy = useWorkspace((s) => s.views[tabId]?.busy ?? false)
  useMarkup((s) => s.docs[tabId]) // the count follows the marks
  const [hidden, setHidden] = useState(true)
  const [error, setError] = useState<string | null>(null)
  if (!requested) return null

  const marks = redactionMarks(tabId)
  const pages = new Set(marks.map((mark) => mark.pageIndex)).size
  const close = (): void => {
    setError(null)
    closeApplyDialog()
  }
  const apply = async (): Promise<void> => {
    setError(null)
    const result = await applyRedactionsTab(tabId, hidden ? DEFAULT_HIDDEN : undefined)
    if (result.ok) {
      closeApplyDialog()
      // The marks are gone, so the mode and its panel have nothing left to show.
      useWorkspace.getState().patchView(tabId, { mode: 'view', tool: 'select', leftPanel: null, openForm: null })
    } else setError(result.message)
  }

  return (
    <Sheet
      open
      onClose={close}
      title="Apply redactions?"
      size="sm"
      onSubmit={() => void apply()}
      actions={
        <>
          <Button appearance="primary" type="submit" disabled={marks.length === 0 || busy}>
            Apply redactions
          </Button>
          <Button appearance="subtle" onClick={close} disabled={busy}>
            Cancel
          </Button>
        </>
      }
    >
      <div data-frame="redact-apply" style={{ display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM }}>
        <Text>
          This permanently removes what is under {plural(marks.length, 'mark')} on {plural(pages, 'page')}: the text, parts of images and shapes, along with any comments, links and form fields they cover.
        </Text>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
          You can undo this until you save and close the file. After that, the removed content cannot be recovered.
        </Text>
        <CheckOption label="Also remove hidden information" description="Document information, metadata, attachments, comments and scripts." checked={hidden} onChange={setHidden} />
        {error && <InfoBar intent="danger">{error}</InfoBar>}
      </div>
    </Sheet>
  )
}
