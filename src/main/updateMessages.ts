/** Which step failed: looking for a newer version, or fetching it. */
export type FailureStage = 'check' | 'download'

/**
 * What to tell the user when an update step fails. Takes the raw error from the updater (never shown as is) and
 * answers in plain words: what Folio could not do, and what, if anything, the user can try.
 */
export function describeFailure(error: unknown, stage: FailureStage): string {
  const text = error instanceof Error ? error.message : String(error)
  const download = stage === 'download'
  if (/ENOTFOUND|ENETUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|net::/i.test(text)) {
    return download
      ? 'Folio couldn’t download the update. Check your internet connection and try again.'
      : 'Folio couldn’t reach the update server. Check your internet connection and try again.'
  }
  if (download && /checksum|sha512|sha256/i.test(text)) {
    return 'Folio discarded the downloaded update because it didn’t pass its integrity check. Try again later.'
  }
  if (download && /ENOSPC/i.test(text)) return 'Folio couldn’t save the update because the disk is full.'
  if (/404|Cannot find latest|No published versions|HttpError/i.test(text)) {
    return download
      ? 'Folio couldn’t download the update because the file wasn’t found. Try again later.'
      : 'Folio couldn’t find update information. Try again later.'
  }
  return download ? 'Folio couldn’t download the update. Try again later.' : 'Folio couldn’t check for updates. Try again later.'
}
