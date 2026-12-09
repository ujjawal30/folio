import { getEngine } from '../engine/pdfiumEngine'
import type { StampTextOptions } from '../engine/types'
import { runChange } from './pages'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

/**
 * Adds text to pages of the tab's document (a header, footer, watermark or Bates number). The file is rewritten,
 * so the step undoes like a page change. Resolves to true when the change was made.
 */
export async function addTextToPages(tabId: string, label: string, options: StampTextOptions): Promise<boolean> {
  if (!guard(tabId, 'modify')) return false
  const error = await runChange(tabId, label, async (before, info) => ({
    data: await getEngine().stampText({ data: before, password: info.password }, options),
    password: info.password
  }))
  if (error) {
    useWorkspace.getState().notify('error', `Couldn’t ${label.toLowerCase()}. Try again. (${error.message})`)
    return false
  }
  const added = label.replace(/^Add /, '')
  useWorkspace.getState().notify('info', `${added.charAt(0).toUpperCase()}${added.slice(1)} added. Save to keep the change.`)
  return true
}
