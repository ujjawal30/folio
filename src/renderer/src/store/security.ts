import { create } from 'zustand'
import { PdfAnnotationSubtype } from '@embedpdf/models'
import { getEngine } from '../engine/pdfiumEngine'
import {
  PdfError,
  type CleanReport,
  type HiddenInspection,
  type HiddenOptions,
  type PdfAnnotationObject
} from '../engine/types'
import { trackOutcome } from './activity'
import { allAnnotations, useMarkup } from './markup'
import { runChange } from './pages'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

// --- Dialog state -----------------------------------------------------------

/** Shows a form of a tool's panel. */
function showForm(tabId: string, tool: string, form: string): void {
  useWorkspace.getState().patchView(tabId, { leftPanel: tool, openForm: form, readMode: false })
}

export const openProtectDialog = (tabId: string): void => showForm(tabId, 'protect', 'protect')
/** The tab whose "Apply redactions" confirmation is open (a sheet, because it permanently removes content). */
export const useApplyRequest = create<{ tabId: string | null }>(() => ({ tabId: null }))

/** Asks to apply the redaction marks; with none, says so (a click must never do nothing). */
export function openApplyDialog(tabId: string): void {
  if (redactionMarks(tabId).length === 0) {
    useWorkspace.getState().notify('info', 'Nothing is marked for redaction yet. Mark text or an area first.')
    return
  }
  useApplyRequest.setState({ tabId })
}
export const closeApplyDialog = (): void => useApplyRequest.setState({ tabId: null })

/** Goes to a redaction mark: scrolls to it and selects it. */
export function showMark(tabId: string, mark: PdfAnnotationObject): void {
  useMarkup.getState().patch(tabId, { selectedId: mark.id, editingId: null })
  useWorkspace.getState().scrollToPage(tabId, mark.pageIndex, mark.rect.origin.y)
}

/** The marks in reading order (page, then top to bottom). */
export function orderedMarks(tabId: string): PdfAnnotationObject[] {
  return [...redactionMarks(tabId)].sort((a, b) => a.pageIndex - b.pageIndex || a.rect.origin.y - b.rect.origin.y || a.rect.origin.x - b.rect.origin.x)
}

/**
 * The Redact panel has four pages and one is on at a time: Mark text and Mark area (the two tools), Find and Review (no tool). Find and
 * Review are the panel's `openForm`; arming a marking tool puts them away. Choosing the page that is already on puts it away.
 */
export function showRedactPage(tabId: string, page: 'find' | 'review'): void {
  const form = page === 'find' ? 'redact-find' : 'redact-review'
  const workspace = useWorkspace.getState()
  const view = workspace.views[tabId]
  if (view?.leftPanel === 'redact' && view.openForm === form) {
    workspace.patchView(tabId, { leftPanel: null, openForm: null, mode: 'view', tool: 'select' })
    return
  }
  if (!guard(tabId, 'modify')) return
  workspace.patchView(tabId, { mode: 'redact', tool: 'select', leftPanel: 'redact', openForm: form, readMode: false })
  if (page === 'find') setTimeout(() => document.querySelector<HTMLInputElement>('[data-frame="inspector"] input[aria-label="Text to find"]')?.focus(), 250)
}
export const openSanitizeDialog = (tabId: string): void => showForm(tabId, 'protect', 'sanitize')

// --- Results ----------------------------------------------------------------

export type Outcome<T = object> = ({ ok: true } & T) | { ok: false; message: string; code?: string }

export const failed = (error: Error): { ok: false; message: string; code?: string } => ({
  ok: false,
  message: error.message,
  code: error instanceof PdfError ? error.code : undefined
})

const notify = (intent: 'info' | 'warning' | 'error', text: string, action?: { label: string; run(): void }): void =>
  useWorkspace.getState().notify(intent, text, action)

// --- Passwords and permissions ----------------------------------------------

export interface ProtectSettings {
  /** '' lets anyone open the file (permissions still apply). */
  userPassword: string
  ownerPassword: string
  /** PdfPermissionFlag bits that stay allowed. */
  permissions: number
}

/** Protects the tab's document with passwords and permissions (AES-256). */
export async function protectTab(
  tabId: string,
  settings: ProtectSettings,
  currentOwnerPassword?: string
): Promise<Outcome> {
  const error = await runChange(tabId, 'Protect with password', async (before, info) => ({
    data: await getEngine().protect(
      { data: before, password: info.password },
      { mode: 'set', ...settings, currentOwnerPassword }
    ),
    // Opening with the owner password keeps the owner's full access for the rest of the session.
    password: settings.ownerPassword
  }))
  if (error) return failed(error)
  notify('info', 'Password protection added. Save to keep the change.')
  return { ok: true }
}

export async function removeProtectionTab(tabId: string, currentOwnerPassword?: string): Promise<Outcome> {
  const error = await runChange(tabId, 'Remove protection', async (before, info) => ({
    data: await getEngine().protect({ data: before, password: info.password }, { mode: 'remove', currentOwnerPassword }),
    password: ''
  }))
  if (error) return failed(error)
  notify('info', 'Password protection removed. Save to keep the change.')
  return { ok: true }
}

/** Lifts the restrictions on an open document by checking the owner password. */
export async function unlockTab(tabId: string, ownerPassword: string): Promise<Outcome> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return { ok: false, message: 'This document was closed. Reopen it and try again.' }
  try {
    const security = await getEngine().unlockOwner(info.engineId, ownerPassword)
    // Reopening later (after a page change, say) must keep the owner's access.
    useWorkspace.getState().updateDocument(tabId, { security, password: ownerPassword })
    notify('info', 'Restrictions lifted while this file is open.')
    return { ok: true }
  } catch (error) {
    return failed(error instanceof Error ? error : new Error(String(error)))
  }
}

// --- Redaction --------------------------------------------------------------

/** The redaction marks placed in a tab's document and not applied yet. */
export function redactionMarks(tabId: string): PdfAnnotationObject[] {
  return allAnnotations(useMarkup.getState().docs[tabId]).filter(
    (annotation) => annotation.type === PdfAnnotationSubtype.REDACT
  )
}

function describe(report: CleanReport): string {
  const parts: string[] = []
  if (report.marks > 0) {
    parts.push(`${report.marks} ${report.marks === 1 ? 'mark' : 'marks'} applied on ${report.pages} ${report.pages === 1 ? 'page' : 'pages'}`)
  }
  if (report.removedAnnotations > 0) {
    parts.push(`Removed ${report.removedAnnotations} comment${report.removedAnnotations === 1 ? '' : 's'}, link${report.removedAnnotations === 1 ? '' : 's'} or field${report.removedAnnotations === 1 ? '' : 's'} under the redactions`)
  }
  if (report.removedGraphics > 0) {
    parts.push(`${report.removedGraphics} shape${report.removedGraphics === 1 ? '' : 's'} removed`)
  }
  parts.push(...report.removed)
  return parts.join('; ')
}

function announce(report: CleanReport, what: string, saving = 'Save to keep the change.', action?: { label: string; run(): void }): void {
  notify('info', `${what}: ${describe(report)}. ${saving}`, action)
  if (report.protectionRemoved) {
    notify('warning', 'Password protection was removed from this file. Open Protect > Protect with password before you save to add it back.')
  }
  for (const warning of report.warnings) notify('warning', warning)
}

/** Permanently applies the tab's redaction marks. Undo brings the file back until the tab is closed. */
export function applyRedactionsTab(tabId: string, hidden?: HiddenOptions): Promise<Outcome<{ report: CleanReport }>> {
  const name = useWorkspace.getState().documents[tabId]?.name ?? 'the document'
  return trackOutcome(`Applying redactions to ${name}`, tabId, () => applyRedactionsNow(tabId, hidden))
}

async function applyRedactionsNow(tabId: string, hidden?: HiddenOptions): Promise<Outcome<{ report: CleanReport }>> {
  if (!guard(tabId, 'modify')) return { ok: false, message: 'The document owner has turned off editing. Open Protect > Protect with password and enter the owner password to unlock.' }
  let report: CleanReport | undefined
  const error = await runChange(tabId, 'Apply redactions', async (before, info) => {
    const result = await getEngine().applyRedactions({ data: before, password: info.password }, { hidden })
    report = result.report
    return { data: result.data, password: result.report.protectionRemoved ? '' : info.password }
  })
  if (error || !report) return failed(error ?? new Error('No changes were made. Place redaction marks first, then apply them.'))
  // As Acrobat does, the redacted file is saved as a copy (name_redacted.pdf); the original stays as it was.
  const redacted = useWorkspace.getState().documents[tabId]
  const copyName = redacted ? `${redacted.name.replace(/.pdf$/i, '')}_redacted.pdf` : undefined
  if (copyName) useWorkspace.getState().updateDocument(tabId, { saveAsName: copyName })
  announce(report, 'Redactions applied', copyName ? `Saving creates a copy named ${copyName}. Your original file stays unchanged.` : undefined, { label: 'Undo', run: () => void import('./edits').then((edits) => edits.undo(tabId)) })
  return { ok: true, report }
}

// --- Hidden information -----------------------------------------------------

export async function inspectHiddenTab(tabId: string): Promise<HiddenInspection> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) throw new Error('This document was closed. Reopen it and try again.')
  const engine = getEngine()
  const data = await engine.save(info.engineId)
  return engine.inspectHidden({ data, password: info.password })
}

/** Removes the chosen kinds of hidden information. Resolves with what was found and removed. */
export async function removeHiddenTab(tabId: string, options: HiddenOptions): Promise<Outcome<{ report: CleanReport }>> {
  if (!guard(tabId, 'modify')) return { ok: false, message: 'The document owner has turned off editing. Open Protect > Protect with password and enter the owner password to unlock.' }
  let report: CleanReport | undefined
  const error = await runChange(tabId, 'Remove hidden information', async (before, info) => {
    const result = await getEngine().removeHidden({ data: before, password: info.password }, options)
    report = result.report
    // Nothing found means nothing to replace, so the document does not become unsaved.
    if (result.report.removed.length === 0) return null
    return { data: result.data, password: result.report.protectionRemoved ? '' : info.password }
  })
  if (error || !report) return failed(error ?? new Error('No hidden information was found to remove.'))
  if (report.removed.length > 0) announce(report, 'Hidden information removed')
  return { ok: true, report }
}
