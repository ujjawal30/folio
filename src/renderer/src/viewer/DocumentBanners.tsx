import { useState } from 'react'
import { Button, makeStyles, Switch, tokens } from '@fluentui/react-components'
import { showProperties } from '../store/actions'
import { documentHasFields, useMarkup } from '../store/markup'
import { isRestricted } from '../store/permissions'
import { dismissSignatureBar, showSignatureDetails, useSignatures } from '../store/signing'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { InfoBar, type InfoIntent } from '../ui/index'
import { describeSignatures, type SignatureKind } from './signatureSummary'

const useStyles = makeStyles({
  stack: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    flexShrink: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    backgroundColor: surfaces.chrome,
    borderBottom: `1px solid ${surfaces.stroke}`
  }
})

const INTENT: Record<SignatureKind, InfoIntent> = { ok: 'success', warn: 'warning', bad: 'danger', unknown: 'info' }

/**
 * The banners under a document's toolbar, one InfoBar each and only the ones that apply: the file is
 * protected (and restricted), it carries digital signatures (and what they add up to), it is a fillable form, or
 * the next save makes a copy (after redaction).
 */
export function DocumentBanners({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)
  const reports = useSignatures((s) => s.reports[tabId])
  const signaturesDismissed = useSignatures((s) => s.dismissed[tabId])
  const hasFields = useMarkup((s) => documentHasFields(s.docs[tabId]))
  const [formDismissed, setFormDismissed] = useState(false)
  const [protectionDismissed, setProtectionDismissed] = useState(false)
  if (!info || !view) return null

  const bars: React.JSX.Element[] = []

  if (isRestricted(info.security) && !protectionDismissed) {
    bars.push(
      <InfoBar
        key="protected"
        intent="warning"
        title="This file is protected"
        actions={
          <Button size="small" appearance="subtle" onClick={() => showProperties(tabId)}>
            Details
          </Button>
        }
        onDismiss={() => setProtectionDismissed(true)}
      >
        Some actions may be restricted by its owner. Open Details to see which.
      </InfoBar>
    )
  }

  if (reports && reports.length > 0 && !signaturesDismissed) {
    const { kind, summary } = describeSignatures(reports)
    bars.push(
      <InfoBar
        key="signatures"
        intent={INTENT[kind]}
        actions={
          <Button size="small" appearance="subtle" onClick={() => showSignatureDetails(tabId)}>
            Details
          </Button>
        }
        onDismiss={() => dismissSignatureBar(tabId)}
      >
        {summary}
      </InfoBar>
    )
  }

  if (hasFields && !formDismissed) {
    bars.push(
      <InfoBar
        key="form"
        intent="info"
        actions={<Switch label="Highlight fields" checked={view.highlightFields} onChange={(_event, data) => patchView(tabId, { highlightFields: data.checked })} />}
        onDismiss={() => setFormDismissed(true)}
      >
        This document has fillable form fields. Click a field to fill it in.
      </InfoBar>
    )
  }

  if (info.saveAsName) {
    bars.push(
      <InfoBar key="copy" intent="info" title="Saving will make a copy">
        {`The next save writes ${info.saveAsName}; the original file is not changed.`}
      </InfoBar>
    )
  }

  if (bars.length === 0) return null
  return (
    <div className={styles.stack} data-frame="banners">
      {bars}
    </div>
  )
}
