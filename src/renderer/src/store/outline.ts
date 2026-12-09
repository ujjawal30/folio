import { getEngine } from '../engine/pdfiumEngine'
import type { OutlineEdit } from '../engine/types'
import { runChange } from './pages'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

/**
 * Changes a document's bookmarks. The file is rewritten, so the step undoes like a page change.
 * Resolves to true when the change was made.
 */
export async function changeOutline(tabId: string, label: string, edit: OutlineEdit): Promise<boolean> {
  if (!guard(tabId, 'modify')) return false
  const error = await runChange(tabId, label, async (before, info) => ({
    data: await getEngine().editOutline({ data: before, password: info.password }, edit),
    password: info.password
  }))
  if (error) {
    useWorkspace.getState().notify('error', `Couldn’t change the bookmarks. Try again. (${error.message})`)
    return false
  }
  return true
}
