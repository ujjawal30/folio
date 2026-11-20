import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import type { CompressOptions, CompressReport } from '../engine/types'
import { trackOutcome } from './activity'
import { runChange } from './pages'
import { guard } from './permissions'
import { failed, type Outcome } from './security'
import { useWorkspace } from './workspace'

export type PresetId = 'lossless' | 'high' | 'balanced' | 'small'

export interface Preset {
  id: PresetId
  title: string
  description: string
  options: Omit<CompressOptions, 'hidden'>
}

export const PRESETS: Preset[] = [
  {
    id: 'lossless',
    title: 'No quality loss',
    description: 'Images stay as they are. Only unused data is dropped and uncompressed streams are packed.',
    options: { maxImageSide: null, jpegQuality: null, deflateStreams: true }
  },
  {
    id: 'high',
    title: 'High quality (print)',
    description: 'Images larger than 2800 pixels are scaled down and photographs are re-encoded at 85% quality.',
    options: { maxImageSide: 2800, jpegQuality: 0.85, deflateStreams: true }
  },
  {
    id: 'balanced',
    title: 'Balanced',
    description: 'Images larger than 1800 pixels are scaled down and photographs are re-encoded at 72% quality. Good for email.',
    options: { maxImageSide: 1800, jpegQuality: 0.72, deflateStreams: true }
  },
  {
    id: 'small',
    title: 'Smallest file (screen)',
    description: 'Images larger than 1200 pixels are scaled down and photographs are re-encoded at 55% quality.',
    options: { maxImageSide: 1200, jpegQuality: 0.55, deflateStreams: true }
  }
]

/** What "also remove hidden information" takes out when ticked while reducing a file. */
export const COMPRESS_HIDDEN = {
  metadata: true,
  attachments: true,
  comments: false,
  scripts: true,
  appData: true,
  bookmarks: false
}

/** Reduces the tab's document. Undo brings the larger file back. `report` is null when nothing got smaller. Shows in the Activity centre. */
export function compressTab(tabId: string, presetId: PresetId, removeHidden: boolean): Promise<Outcome<{ report: CompressReport | null }>> {
  const name = useWorkspace.getState().documents[tabId]?.name ?? 'the document'
  return trackOutcome(`Reducing the size of ${name}`, tabId, () => compressNow(tabId, presetId, removeHidden), {
    message: (outcome) => (!outcome.ok ? undefined : outcome.report ? `${Math.max(0, Math.round((1 - outcome.report.after / Math.max(1, outcome.report.before)) * 100))}% smaller` : 'Nothing could be made smaller')
  })
}

async function compressNow(
  tabId: string,
  presetId: PresetId,
  removeHidden: boolean
): Promise<Outcome<{ report: CompressReport | null }>> {
  if (!guard(tabId, 'modify')) return { ok: false, message: 'Editing is not allowed on this document.' }
  const preset = PRESETS.find((candidate) => candidate.id === presetId)
  if (!preset) return { ok: false, message: 'That setting does not exist.' }
  let report: CompressReport | null = null
  const error = await runChange(tabId, 'Reduce file size', async (before, info) => {
    const result = await getEngine().compress(
      { data: before, password: info.password },
      { ...preset.options, hidden: removeHidden ? COMPRESS_HIDDEN : undefined }
    )
    if (result.report.after >= result.report.before && !result.report.protectionRemoved && result.report.removed.length === 0) {
      return null
    }
    report = result.report
    return { data: result.data, password: result.report.protectionRemoved ? '' : info.password }
  })
  if (error) return failed(error)
  if (report) {
    const { protectionRemoved } = report as CompressReport
    useWorkspace.getState().notify('info', 'File size reduced. Save the file to keep the change.')
    if (protectionRemoved) {
      useWorkspace
        .getState()
        .notify('warning', 'The password protection was removed from this file. Use Protect to set it again before saving.')
    }
  }
  return { ok: true, report }
}

/** Shows the Compress form in the tool panel. */
export const openCompressDialog = (tabId: string): void => useWorkspace.getState().patchView(tabId, { leftPanel: 'compress', readMode: false })
