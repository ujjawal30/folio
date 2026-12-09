import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import type { AttachmentInfo, BackgroundOptions, LinkStyle, NewButton, NewLink, PageRect, PdfSource } from '../engine/types'
import { runChange } from './pages'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

// Content added to a page or a document from the Edit panel: links, buttons, backgrounds and attached files.

const plain = (message: string): string => message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

/** Replaces the document with a changed copy of itself (one undo step); tells the user if that failed. */
async function change(tabId: string, label: string, make: (source: PdfSource) => Promise<ArrayBuffer>): Promise<boolean> {
  if (!guard(tabId, 'modify')) return false
  const error = await runChange(tabId, label, async (before, info) => ({ data: await make({ data: before, password: info.password }), password: info.password }))
  if (error) {
    useWorkspace.getState().notify('error', `Couldn’t ${label.toLowerCase()}. Try again. (${plain(error.message)})`)
    return false
  }
  return true
}

export const addLinkTo = (tabId: string, link: NewLink): Promise<boolean> => change(tabId, 'Add link', (source) => getEngine().addLink(source, link))

/** Gives a link new details (where it goes) over the same box, as one undo step. */
export const replaceLink = (tabId: string, page: number, old: PageRect, link: NewLink): Promise<boolean> =>
  change(tabId, 'Edit link', async (source) => {
    const without = await getEngine().removeLink(source, page, old)
    return getEngine().addLink({ data: without, password: source.password }, link)
  })

export const removeLinkFrom = (tabId: string, page: number, rect: PageRect): Promise<boolean> =>
  change(tabId, 'Remove link', (source) => getEngine().removeLink(source, page, rect))

export const addButtonTo = (tabId: string, button: NewButton): Promise<boolean> => change(tabId, 'Add button', (source) => getEngine().addButton(source, button))

export const applyBackground = (tabId: string, options: BackgroundOptions): Promise<boolean> =>
  change(tabId, 'Add background', (source) => getEngine().addBackground(source, options))

export const attachFiles = (tabId: string, files: { name: string; data: Uint8Array }[]): Promise<boolean> =>
  change(tabId, 'Attach file', (source) => getEngine().editAttachments(source, { add: files.map((file) => ({ name: file.name, data: file.data.slice().buffer })) }))

export const removeAttachment = (tabId: string, index: number): Promise<boolean> =>
  change(tabId, 'Remove attachment', (source) => getEngine().editAttachments(source, { remove: [index] }))

/** Asks where to save one attached file and writes it. */
export async function saveAttachment(tabId: string, index: number, name: string): Promise<void> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return
  try {
    const data = await getEngine().getAttachment(info.engineId, index)
    await window.api.saveFile({ suggestedName: name, data })
  } catch (error) {
    useWorkspace.getState().notify('error', `Couldn’t save ${name}. Try again. (${plain(error instanceof Error ? error.message : String(error))})`)
  }
}

/** The kinds of address a link or button can go to besides a page: what each becomes in the file (https://, mailto:, tel:, sms:). */
export type AddressKind = 'web' | 'email' | 'phone' | 'sms'

/** The addresses the viewer hands to the system to open (a web page in the browser, a new mail, a call or a text message). */
export const OPENABLE = /^(https?|mailto|tel|sms):/i

const withoutScheme = (text: string, scheme: string): string => text.trim().replace(new RegExp(`^${scheme}:`, 'i'), '').trim()

/** The address as it is stored in the link, or null when the text is not a valid address of that kind. */
export function linkAddress(kind: AddressKind, text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  if (kind === 'web') {
    // "localhost:3000" is a host and a port, not a scheme; a scheme is followed by //.
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    try {
      const url = new URL(withScheme)
      return (url.protocol === 'https:' || url.protocol === 'http:') && (url.hostname.includes('.') || url.hostname === 'localhost') ? url.toString() : null
    } catch {
      return null
    }
  }
  if (kind === 'email') {
    // An address, and optionally a query such as ?subject=Hello.
    const [address, ...query] = withoutScheme(trimmed, 'mailto').split('?')
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)) return null
    return `mailto:${address}${query.length > 0 ? `?${query.join('?').replace(/ /g, '%20')}` : ''}`
  }
  const scheme = kind === 'phone' ? 'tel' : 'sms'
  const number = withoutScheme(trimmed, scheme)
  if (!/^[+\d\s().-]+$/.test(number)) return null
  const digits = number.replace(/\D/g, '')
  if (digits.length < 5 || digits.length > 18) return null
  return `${scheme}:${number.startsWith('+') ? '+' : ''}${digits}`
}

/** A link's address in words, for a tooltip. */
export function describeAddress(url: string): string {
  if (/^mailto:/i.test(url)) return `Email ${url.slice(7).split('?')[0]}`
  if (/^tel:/i.test(url)) return `Call ${url.slice(4)}`
  if (/^sms:/i.test(url)) return `Text ${url.slice(4)}`
  return url
}

// --- Attached files, as listed in the panel -----------------------------------------------

interface AttachmentStore {
  items: Record<string, AttachmentInfo[]>
}

export const useAttachments = create<AttachmentStore>(() => ({ items: {} }))

export async function refreshAttachments(tabId: string): Promise<void> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return
  try {
    const list = await getEngine().listAttachments(info.engineId)
    useAttachments.setState((state) => ({ items: { ...state.items, [tabId]: list } }))
  } catch {
    useAttachments.setState((state) => ({ items: { ...state.items, [tabId]: [] } }))
  }
}

// --- Drawing a link or a button on the page --------------------------------------------------

/** What the next rectangle drawn on a page becomes. */
export interface Placement {
  tabId: string
  kind: 'link' | 'button'
  url?: string
  targetPage?: number
  caption?: string
  /** For a link: how it is drawn. */
  style?: LinkStyle
}

interface PlacementStore {
  placing: Placement | null
}

export const usePlacement = create<PlacementStore>(() => ({ placing: null }))
export const startPlacement = (placement: Placement): void => usePlacement.setState({ placing: placement })
export const stopPlacement = (): void => usePlacement.setState({ placing: null })
