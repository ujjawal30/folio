import { Button, makeStyles, tokens } from '@fluentui/react-components'
import { Dismiss16Regular, ShieldCheckmark20Regular, ShieldError20Regular, ShieldQuestion20Regular } from '@fluentui/react-icons'
import type { SignatureReport } from '@shared/ipc'
import { dismissSignatureBar, showSignatureDetails, useSignatures } from '../store/signing'

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`
  },
  ok: { backgroundColor: tokens.colorStatusSuccessBackground1, color: tokens.colorStatusSuccessForeground1 },
  bad: { backgroundColor: tokens.colorStatusDangerBackground1, color: tokens.colorStatusDangerForeground1 },
  warn: { backgroundColor: tokens.colorStatusWarningBackground1, color: tokens.colorStatusWarningForeground1 },
  unknown: { backgroundColor: tokens.colorNeutralBackground3, color: tokens.colorNeutralForeground2 },
  text: { flex: 1, minWidth: 0, color: tokens.colorNeutralForeground1 },
  icon: { display: 'inline-flex' }
})

const when = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'an unknown time'

export type SignatureKind = 'ok' | 'warn' | 'bad' | 'unknown'

/** What a document's signatures add up to: how good or bad it is, and a sentence saying so. */
export function describeSignatures(reports: SignatureReport[]): { kind: SignatureKind; summary: string } {
  const broken = reports.some((r) => r.status === 'invalid' || r.status === 'modified')
  const unknown = reports.some((r) => r.status === 'unsupported')
  const failed = reports.find((r) => r.trust.state === 'failed')
  const untrusted = reports.some((r) => r.trust.state !== 'trusted')
  const first = reports[0]
  const last = reports[reports.length - 1]
  const kind = broken || failed ? 'bad' : unknown ? 'unknown' : untrusted ? 'warn' : 'ok'
  const summary = broken
    ? 'At least one signature no longer holds: the document was changed after it was signed.'
    : failed
      ? `Signed by ${failed.signer}, but the signer’s certificate has a problem: ${failed.trust.problems[0]}`
      : unknown
        ? 'This document has digital signatures that this app could not check.'
        : reports.length === 1
          ? untrusted
            ? `Signed by ${first.signer} on ${when(first.signedAt)}. The document has not changed since, but the signer is not trusted yet.`
            : `Signed by ${first.signer} on ${when(first.signedAt)}. The document has not changed since, and the signer is trusted.`
          : untrusted
            ? `${reports.length} digital signatures, all intact. At least one signer is not trusted yet. The latest is by ${last.signer}.`
            : `${reports.length} digital signatures, all intact and trusted. The latest is by ${last.signer}.`
  return { kind, summary }
}

/** A bar under the toolbar for a document that carries digital signatures, saying whether they still hold and whether the signer is trusted. */
export function SignatureBar({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const reports = useSignatures((s) => s.reports[tabId])
  const dismissed = useSignatures((s) => s.dismissed[tabId])
  if (!reports || reports.length === 0 || dismissed) return null

  const { kind, summary } = describeSignatures(reports)
  const Icon = kind === 'bad' ? ShieldError20Regular : kind === 'ok' ? ShieldCheckmark20Regular : ShieldQuestion20Regular

  return (
    <div className={`${styles.bar} ${styles[kind]}`} role="status">
      <span className={styles.icon}>
        <Icon />
      </span>
      <span className={styles.text}>{summary}</span>
      <Button size="small" appearance="subtle" onClick={() => showSignatureDetails(tabId)}>
        Details
      </Button>
      <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} aria-label="Hide" onClick={() => dismissSignatureBar(tabId)} />
    </div>
  )
}
