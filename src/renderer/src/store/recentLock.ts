import { getEngine } from '../engine/pdfiumEngine'
import { PdfError } from '../engine/types'
import { useWorkspace } from './workspace'

/**
 * Whether the bytes need a password to open (a user password; a file with only an owner password opens freely).
 * Undefined when that cannot be told, for example because the bytes are damaged.
 */
export async function needsPassword(bytes: ArrayBuffer): Promise<boolean | undefined> {
  const engine = getEngine()
  try {
    const opened = await engine.open(bytes.slice(0), '')
    await engine.close(opened.docId)
    return false
  } catch (error) {
    if (error instanceof PdfError && (error.code === 'password-required' || error.code === 'wrong-password')) return true
    return undefined
  }
}

/** Tells the recent list whether a file is locked. A locked file loses its thumbnail and never gets another. */
export async function recordLock(path: string, locked: boolean): Promise<void> {
  const known = useWorkspace.getState().recents.find((recent) => recent.path === path)
  if (known && (known.locked ?? false) === locked) return
  useWorkspace.getState().setRecents(await window.api.setRecentLocked(path, locked))
}
