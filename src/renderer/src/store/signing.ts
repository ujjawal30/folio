import { create } from 'zustand'
import type { CertificateChoice, CertificateInfo, SignatureHint, SignatureReport, TrustImportResult, TrustListing } from '@shared/ipc'
import type { SignatureLook } from '../engine/types'
import { getEngine } from '../engine/pdfiumEngine'
import { openPaths } from './actions'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

// Digital signatures. A signed file must be written exactly as the signer produced it, so signing
// always makes a new file on disk and opens that; Folio's own Save would rewrite the bytes.

export interface SignArea {
  page: number
  /** Points from the top-left of the page. */
  rect: { x: number; y: number; width: number; height: number }
}

interface SignDialogState {
  open: boolean
  tabId: string | null
  /** The dialog is hidden while the user drags the signature's place on a page. */
  picking: boolean
  area: SignArea | null
}

export const useSignDialog = create<SignDialogState>(() => ({ open: false, tabId: null, picking: false, area: null }))

export const openSignDialog = (tabId: string): void => useSignDialog.setState({ open: true, tabId, picking: false, area: null })
export const closeSignDialog = (): void => {
  const { tabId, picking } = useSignDialog.getState()
  if (picking && tabId) useWorkspace.getState().patchView(tabId, { mode: 'view', tool: 'select' })
  useSignDialog.setState({ open: false, tabId: null, picking: false, area: null })
}

/** Hides the dialog and lets the user drag the signature's place on the page. */
export function startPickingArea(): void {
  const { tabId } = useSignDialog.getState()
  if (!tabId) return
  useSignDialog.setState({ open: false, picking: true })
  useWorkspace.getState().patchView(tabId, { mode: 'sign', tool: 'sign-area' })
}

export function finishPickingArea(area: SignArea | null): void {
  const { tabId } = useSignDialog.getState()
  if (tabId) useWorkspace.getState().patchView(tabId, { mode: 'view', tool: 'select' })
  useSignDialog.setState((state) => ({ open: true, picking: false, area: area ?? state.area }))
}

// --- Digital IDs ------------------------------------------------------------

export async function chooseIdentity(): Promise<CertificateChoice | null> {
  return window.api.chooseCertificate()
}

export async function inspectIdentity(path: string, password: string): Promise<CertificateInfo | { error: string }> {
  return window.api.inspectCertificate(path, password)
}

export interface NewIdentity {
  name: string
  organization: string
  email: string
  years: number
  password: string
}

/** Makes a self-signed digital ID and asks where to save it. Resolves to the saved file, null if cancelled, or an error. */
export async function createIdentity(request: NewIdentity): Promise<CertificateChoice | null | { error: string }> {
  const made = await window.api.createCertificate(request)
  if ('error' in made) return made
  const saved = await window.api.exportFile({ suggestedName: `${request.name.trim() || 'Digital ID'}.pfx`, data: made.data })
  return saved ? { path: saved.path, name: saved.name } : null
}

// --- Signing ----------------------------------------------------------------

export interface SignSettings {
  certPath: string
  password: string
  reason: string
  location: string
  contact: string
  /** null for an invisible signature. */
  area: SignArea | null
}

/** Signs the tab's document into a new file, which opens in a new tab. Resolves to an error message, or null. */
export async function signTab(tabId: string, settings: SignSettings): Promise<{ error: string } | { saved: string } | null> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return { error: 'This document was closed. Reopen it and try again.' }
  if (!guard(tabId, 'modify')) return { error: 'The document owner has turned off signing. Open Protect > Protect with password and enter the owner password to unlock.' }
  if (info.security.encrypted) {
    return { error: 'To sign this file, remove password protection in Protect > Protect with password first, then try again.' }
  }
  const bytes = new Uint8Array(await getEngine().save(info.engineId))
  const result = await window.api.signPdf(bytes, {
    certPath: settings.certPath,
    password: settings.password,
    reason: settings.reason,
    location: settings.location,
    contact: settings.contact,
    page: settings.area?.page ?? 0,
    rect: settings.area?.rect ?? null
  })
  if ('error' in result) return { error: result.error }
  const stem = info.name.replace(/\.pdf$/i, '')
  const saved = await window.api.saveFile({ suggestedName: `${stem} (signed).pdf`, data: result.data })
  if (!saved) return null
  await openPaths([saved.path])
  return { saved: saved.path }
}

// --- Checking signatures in files that are opened ---------------------------

interface SignatureState {
  reports: Record<string, SignatureReport[]>
  /** How the signed fields' appearances are laid out, so the viewer can redraw their validity mark and label. */
  looks: Record<string, SignatureLook[]>
  /** Tabs whose signature bar was closed. */
  dismissed: Record<string, boolean>
  details: string | null
}

export const useSignatures = create<SignatureState>(() => ({ reports: {}, looks: {}, dismissed: {}, details: null }))

const MARKER = Array.from('/ByteRange').map((character) => character.charCodeAt(0))

/** True when the bytes mention a signature's byte range, which is quick to find and rules most files out. */
function mayBeSigned(bytes: Uint8Array): boolean {
  for (let at = bytes.indexOf(MARKER[0]); at >= 0 && at + MARKER.length <= bytes.length; at = bytes.indexOf(MARKER[0], at + 1)) {
    if (MARKER.every((byte, offset) => bytes[at + offset] === byte)) return true
  }
  return false
}

/** The bytes each signed tab was checked with, so its signatures can be checked again when the trusted certificates change. */
const checked = new Map<string, { bytes: Uint8Array; hints: SignatureHint[] }>()

/** Checks the signatures in a file that was just opened, and remembers the result for its tab. */
export async function checkSignatures(tabId: string, bytes: Uint8Array, password = ''): Promise<void> {
  if (!mayBeSigned(bytes)) return
  try {
    // What the signatures say about themselves comes from an unprotected copy (a protected file's own text is scrambled), and so do the
    // appearance layouts; a file that cannot be read that way is still checked, and keeps the file's own drawing.
    const fields = await getEngine()
      .signatureFields({ data: bytes.slice().buffer, password })
      .catch(() => ({ looks: [] as SignatureLook[], hints: [] as SignatureHint[] }))
    const reports = await window.api.verifySignatures(bytes, fields.hints)
    if (reports.length > 0) {
      checked.set(tabId, { bytes, hints: fields.hints })
      useSignatures.setState((state) => ({ reports: { ...state.reports, [tabId]: reports }, looks: { ...state.looks, [tabId]: fields.looks } }))
    }
  } catch {
    // A file whose signatures cannot be read is shown as an ordinary document.
  }
}

export function forgetSignatures(tabId: string): void {
  checked.delete(tabId)
  useSignatures.setState((state) => {
    const { [tabId]: _removed, ...reports } = state.reports
    const { [tabId]: _looks, ...looks } = state.looks
    return { reports, looks }
  })
}

// --- Trusted certificates -----------------------------------------------------

interface TrustState {
  listing: TrustListing | null
  busy: boolean
  /** What the last import did, or why it failed. */
  message: string
}

export const useTrust = create<TrustState>(() => ({ listing: null, busy: false, message: '' }))

/** Applies a change to the trusted certificates, then checks every open signed document again against the new list. */
async function changeTrust(change: () => Promise<TrustListing | TrustImportResult>, describe?: (result: { added: number; skipped: number }) => string): Promise<void> {
  useTrust.setState({ busy: true, message: '' })
  try {
    const result = await change()
    let message = ''
    if (result && 'error' in result) message = result.error
    else if (result && 'added' in result) message = describe ? describe(result) : ''
    const listing = result && 'certificates' in result ? result : await window.api.trustList()
    useTrust.setState({ listing, message })
    for (const [tabId, { bytes, hints }] of [...checked]) {
      const reports = await window.api.verifySignatures(bytes, hints)
      useSignatures.setState((state) => ({ reports: { ...state.reports, [tabId]: reports } }))
    }
  } catch (error) {
    useTrust.setState({ message: error instanceof Error ? error.message : String(error) })
  } finally {
    useTrust.setState({ busy: false })
  }
}

export async function loadTrust(): Promise<void> {
  useTrust.setState({ listing: await window.api.trustList() })
}

export const trustCertificates = (certificates: string[], label: string): Promise<void> => changeTrust(() => window.api.trustAdd(certificates, label))
export const removeTrusted = (sha256: string): Promise<void> => changeTrust(() => window.api.trustRemove(sha256))
export const setTrustOnline = (online: boolean): Promise<void> => changeTrust(() => window.api.trustSetOnline(online))
export const importTrustFiles = (): Promise<void> =>
  changeTrust(
    () => window.api.trustImportFiles(),
    ({ added, skipped }) => (added === 0 ? 'No new certificates were found in those files.' : `Trusted ${plural(added, 'certificate')}${skipped > 0 ? `, ${skipped} already trusted` : ''}.`)
  )
export const importAcrobatTrust = (): Promise<void> =>
  changeTrust(
    () => window.api.trustImportAcrobat(),
    ({ added }) => (added === 0 ? 'Everything in Acrobat’s list was already trusted.' : `Trusted ${plural(added, 'certificate')} from Adobe Acrobat’s list.`)
  )

const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

export const dismissSignatureBar = (tabId: string): void =>
  useSignatures.setState((state) => ({ dismissed: { ...state.dismissed, [tabId]: true } }))
export const showSignatureDetails = (tabId: string | null): void => useSignatures.setState({ details: tabId })

/** Check signatures: opens the details of the document's signatures, or says there are none (a click must never do nothing). */
export function reviewSignatures(tabId: string): void {
  if ((useSignatures.getState().reports[tabId] ?? []).length === 0) {
    useWorkspace.getState().notify('info', 'This document has no digital signatures to check.')
    return
  }
  showSignatureDetails(tabId)
}
