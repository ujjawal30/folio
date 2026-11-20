import { create } from 'zustand'

/** Something that went wrong and needs more than a toast: what happened, the likely reason, the raw detail, and ways on. */
export interface ErrorReport {
  title: string
  /** What happened, in a sentence the reader can act on. */
  summary: string
  /** What the system or library said, kept for copying into a bug report. */
  detail: string
  /** What the user can do about it; the first one is the primary button. */
  actions: { label: string; run(): void }[]
}

export const useErrorSheet = create<{ report: ErrorReport | null }>(() => ({ report: null }))

export function showError(report: ErrorReport): void {
  useErrorSheet.setState({ report })
}

export function closeError(): void {
  useErrorSheet.setState({ report: null })
}

/** The likely reason for a failure, from the error codes and phrases the file system and PDFium use. */
export function explainFailure(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (/EBUSY|EPERM|EACCES|being used by another|permission denied|read-only/i.test(text)) return 'The file is open in another program, or Folio is not allowed to write there.'
  if (/ENOSPC|no space/i.test(text)) return 'The disk is full.'
  if (/ENOENT|not found|no such file/i.test(text)) return 'The file or its folder is no longer there.'
  if (/format|corrupt|damaged|invalid|xref|trailer/i.test(text)) return 'The file looks damaged or is not a PDF.'
  if (/password/i.test(text)) return 'The file needs a password that was not accepted.'
  return 'Something unexpected stopped it.'
}

/** Shows the error sheet for a failure, with the plain reason on top and the raw message under "Details". */
export function failWithSheet(title: string, error: unknown, actions: ErrorReport['actions'] = []): void {
  showError({ title, summary: explainFailure(error), detail: error instanceof Error ? error.message : String(error), actions })
}
