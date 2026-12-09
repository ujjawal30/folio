import type { SignatureReport } from '@shared/ipc'

/** What a document's digital signatures add up to, as one verdict and one sentence (the banner, the status bar and the Inspector all say it). */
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
    ? 'At least one signature is invalid because the document changed after it was signed.'
    : failed
      ? `${failed.signer} signed this document, but their certificate has a problem: ${failed.trust.problems[0]}`
      : unknown
        ? 'This document has digital signatures that Folio couldn’t verify.'
        : reports.length === 1
          ? untrusted
            ? `Signed by ${first.signer} on ${when(first.signedAt)}. The document hasn’t changed since, but Folio doesn’t trust the signer yet.`
            : `Signed by ${first.signer} on ${when(first.signedAt)}. The document hasn’t changed since, and the signer is trusted.`
          : untrusted
            ? `${reports.length} digital signatures, all unchanged since signing. At least one signer isn’t trusted yet. The latest is by ${last.signer}.`
            : `${reports.length} digital signatures, all unchanged since signing and trusted. The latest is by ${last.signer}.`
  return { kind, summary }
}
