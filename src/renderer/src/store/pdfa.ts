import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import type { PdfAReport } from '../engine/types'
import { runChange } from './pages'
import { guard } from './permissions'
import { failed, type Outcome } from './security'
import { useWorkspace } from './workspace'

// PDF/A: what keeps a file from being PDF/A-2b, and a conversion for the files it can fix.
// This is a check of common problems, not a validator, and the dialog says so.

interface PdfaState {
  tabId: string | null
  report: PdfAReport | null
  checking: boolean
  /** What the last conversion changed. */
  changes: string[] | null
  error: string | null
}

export const usePdfaDialog = create<PdfaState>(() => ({ tabId: null, report: null, checking: false, changes: null, error: null }))

export const closePdfaDialog = (): void => usePdfaDialog.setState({ tabId: null, report: null, checking: false, changes: null, error: null })

/** Opens the dialog and checks the tab's document. */
export async function openPdfaDialog(tabId: string): Promise<void> {
  usePdfaDialog.setState({ tabId, report: null, checking: true, changes: null, error: null })
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return
  try {
    const engine = getEngine()
    const data = await engine.save(info.engineId)
    const report = await engine.checkPdfA({ data, password: info.password })
    usePdfaDialog.setState({ report, checking: false })
  } catch (error) {
    usePdfaDialog.setState({ checking: false, error: error instanceof Error ? error.message : String(error) })
  }
}

/** Converts the tab's document to PDF/A-2b (as far as possible). Undo brings the original back. */
export async function convertTab(tabId: string): Promise<Outcome<{ changes: string[] }>> {
  if (!guard(tabId, 'modify')) return { ok: false, message: 'The document owner has turned off editing. Open Protect > Protect with password and enter the owner password to unlock.' }
  const profile = await window.api.pdfaProfile()
  if (!profile) return { ok: false, message: 'Folio couldn’t find the Windows sRGB color profile that PDF/A needs.' }
  let changes: string[] = []
  let report: PdfAReport | null = null
  let protectionRemoved = false
  const error = await runChange(tabId, 'Convert to PDF/A', async (before, info) => {
    const result = await getEngine().convertToPdfA(
      { data: before, password: info.password },
      profile.buffer.slice(profile.byteOffset, profile.byteOffset + profile.byteLength) as ArrayBuffer
    )
    changes = result.changes
    report = result.report
    protectionRemoved = result.changes.some((change) => /password/i.test(change))
    return { data: result.data, password: protectionRemoved ? '' : info.password }
  })
  if (error) return failed(error)
  usePdfaDialog.setState({ report, changes })
  useWorkspace.getState().notify('info', 'Converted to PDF/A. Save to keep the change, and check the result with a PDF/A validator before you rely on it.')
  return { ok: true, changes }
}
