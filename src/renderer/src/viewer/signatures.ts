import { create } from 'zustand'

export type SignatureKind = 'signature' | 'initials'

export interface SavedSignature {
  id: string
  kind: SignatureKind
  /** PNG with a transparent background. */
  dataUrl: string
  width: number
  height: number
}

const STORAGE_KEY = 'folio.signatures'
const CHOSEN_KEY = 'folio.signatures.chosen'
/** How many of each kind are kept. */
export const MAX_PER_KIND = 4

function load(): SavedSignature[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    // Signatures saved before initials existed have no kind.
    return Array.isArray(parsed) ? (parsed as SavedSignature[]).map((item) => ({ ...item, kind: item.kind ?? 'signature' })) : []
  } catch {
    return []
  }
}

function loadChosen(): Partial<Record<SignatureKind, string>> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CHOSEN_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Partial<Record<SignatureKind, string>>) : {}
  } catch {
    return {}
  }
}

const save = (signatures: SavedSignature[], chosen: Partial<Record<SignatureKind, string>>): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(signatures))
    localStorage.setItem(CHOSEN_KEY, JSON.stringify(chosen))
  } catch {
    // They are still usable for this session.
  }
}

interface SignatureStore {
  signatures: SavedSignature[]
  /** The one of each kind that the Sign tool places. */
  chosen: Partial<Record<SignatureKind, string>>
  /** Whether the create dialog is showing, and for which kind. */
  dialogOpen: boolean
  dialogKind: SignatureKind
  /** Saves a new one and makes it the one placed. */
  add(signature: Omit<SavedSignature, 'id' | 'kind'>, kind?: SignatureKind): void
  remove(id: string): void
  choose(id: string): void
  openDialog(open: boolean, kind?: SignatureKind): void
}

/** Signatures and initials the user has made, kept on this computer only. */
export const useSignatures = create<SignatureStore>((set, get) => ({
  signatures: load(),
  chosen: loadChosen(),
  dialogOpen: false,
  dialogKind: 'signature',
  add: (signature, kind = get().dialogKind) => {
    const created: SavedSignature = { ...signature, kind, id: crypto.randomUUID() }
    // The newest first; each kind keeps its own few.
    const same = [created, ...get().signatures.filter((item) => item.kind === kind)].slice(0, MAX_PER_KIND)
    const signatures = [...same, ...get().signatures.filter((item) => item.kind !== kind)]
    const chosen = { ...get().chosen, [kind]: created.id }
    set({ signatures, chosen })
    save(signatures, chosen)
  },
  remove: (id) => {
    const signatures = get().signatures.filter((item) => item.id !== id)
    const chosen = { ...get().chosen }
    for (const kind of ['signature', 'initials'] as const) if (chosen[kind] === id) delete chosen[kind]
    set({ signatures, chosen })
    save(signatures, chosen)
  },
  choose: (id) => {
    const item = get().signatures.find((candidate) => candidate.id === id)
    if (!item) return
    const chosen = { ...get().chosen, [item.kind]: id }
    set({ chosen })
    save(get().signatures, chosen)
  },
  openDialog: (dialogOpen, kind) => set((state) => ({ dialogOpen, dialogKind: kind ?? (dialogOpen ? 'signature' : state.dialogKind) }))
}))

/** Those of one kind, the one placed first. */
export function signaturesOf(signatures: SavedSignature[], chosen: Partial<Record<SignatureKind, string>>, kind: SignatureKind): SavedSignature[] {
  const all = signatures.filter((item) => item.kind === kind)
  const first = all.find((item) => item.id === chosen[kind])
  return first ? [first, ...all.filter((item) => item !== first)] : all
}

/** The signature (or initials) the Sign tool places now: the one chosen, else the newest. */
export function activeSignature(kind: SignatureKind = 'signature'): SavedSignature | undefined {
  const { signatures, chosen } = useSignatures.getState()
  return signaturesOf(signatures, chosen, kind)[0]
}

/** Whether any of a kind is saved (for deciding whether to ask the user to make one). */
export const hasSignature = (kind: SignatureKind = 'signature'): boolean => useSignatures.getState().signatures.some((item) => item.kind === kind)

/** Decodes a base64 data URL. fetch() cannot be used: the content security policy does not allow data: requests. */
export function dataUrlToBytes(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(',')
  const binary = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}
