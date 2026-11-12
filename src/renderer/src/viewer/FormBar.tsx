import { useState } from 'react'
import {
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Switch
} from '@fluentui/react-components'
import { Dismiss16Regular } from '@fluentui/react-icons'
import { documentHasFields, useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'

/** Tells the user a document is a form, and lets them show or hide the field highlighting. */
export function FormBar({ tabId }: { tabId: string }): React.JSX.Element | null {
  const hasFields = useMarkup((s) => documentHasFields(s.docs[tabId]))
  const highlight = useWorkspace((s) => s.views[tabId]?.highlightFields ?? true)
  const patchView = useWorkspace((s) => s.patchView)
  const [dismissed, setDismissed] = useState(false)
  if (!hasFields || dismissed) return null

  return (
    <MessageBar intent="info" layout="singleline" shape="square">
      <MessageBarBody>This document has fillable form fields. Click a field to fill it in.</MessageBarBody>
      <MessageBarActions
        containerAction={
          <Button appearance="transparent" size="small" aria-label="Dismiss" icon={<Dismiss16Regular />} onClick={() => setDismissed(true)} />
        }
      >
        <Switch
          label="Highlight fields"
          checked={highlight}
          onChange={(_event, data) => patchView(tabId, { highlightFields: data.checked })}
        />
      </MessageBarActions>
    </MessageBar>
  )
}
