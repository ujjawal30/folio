import { getEngine } from '../engine/pdfiumEngine'
import type { ExportReport } from '../engine/types'
import { startJob } from './activity'
import { parsePageRanges } from './pages'
import { guard } from './permissions'
import type { Outcome } from './security'
import { useWorkspace } from './workspace'

export type ExportKind = 'images' | 'docx' | 'docx-word' | 'xlsx' | 'pptx' | 'txt'

/** The formats the Convert panel offers. The one in use is the view's `openForm` (null: none chosen, Word shown first). */
export const EXPORT_KINDS: ExportKind[] = ['docx', 'pptx', 'xlsx', 'images', 'txt']

/** What each format is called after "Convert to". */
export const EXPORT_NAMES: Record<string, string> = { docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel', images: 'images', txt: 'text' }

/** Shows the Convert panel on a format. */
export const openExportDialog = (tabId: string, kind: ExportKind | null = null): void => {
  useWorkspace.getState().patchView(tabId, { leftPanel: 'convert', openForm: kind, readMode: false })
}

export interface ExportSettings {
  kind: ExportKind
  /** Text range such as "1-3, 5", or '' for every page. */
  range: string
  /** Pictures: PNG or JPEG and the resolution. */
  imageFormat: 'png' | 'jpeg'
  dpi: number
  /** PowerPoint: look like the pages, or rebuild as editable text. */
  slides: 'pictures' | 'editable'
  includeImages: boolean
}

export interface ExportSummary {
  what: string
  where: string
  report?: ExportReport
}

const baseName = (name: string): string => name.replace(/\.pdf$/i, '')
const MAX_PIXELS = 36_000_000

function bufferOf(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(bytes)
}

/** Exports the tab's document (or some of its pages). Resolves with what was saved, or the reason it was not. */
export async function exportTab(
  tabId: string,
  settings: ExportSettings,
  progress: (fraction: number) => void
): Promise<Outcome<{ summary: ExportSummary | null }>> {
  const name = useWorkspace.getState().documents[tabId]?.name ?? 'the document'
  const job = startJob(`Exporting ${name}`, { tabId })
  try {
    const outcome = await exportNow(tabId, settings, (fraction) => {
      progress(fraction)
      job.update(fraction)
    })
    if (outcome.ok && outcome.summary === null) job.cancelled('Canceled')
    else if (outcome.ok && outcome.summary) job.finish({ ok: true, message: `Saved ${outcome.summary.what}` }, { path: outcome.summary.where })
    else job.finish(outcome)
    return outcome
  } catch (error) {
    job.fail(error instanceof Error ? error.message : String(error))
    throw error
  }
}

async function exportNow(
  tabId: string,
  settings: ExportSettings,
  progress: (fraction: number) => void
): Promise<Outcome<{ summary: ExportSummary | null }>> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return { ok: false, message: 'This document was closed. Reopen it and try again.' }
  if (!guard(tabId, 'copy')) return { ok: false, message: 'The document owner has turned off copying content. Open Protect > Protect with password and enter the owner password to unlock.' }

  let pages: number[] | null = null
  if (settings.range.trim() !== '') {
    const parsed = parsePageRanges(settings.range, info.pageCount)
    if ('error' in parsed) return { ok: false, message: parsed.error }
    pages = parsed.pages
  }
  const engine = getEngine()
  const name = baseName(info.name)

  try {
    if (settings.kind === 'images') {
      const list = pages ?? Array.from({ length: info.pageCount }, (_, index) => index)
      const digits = String(info.pageCount).length
      const files: { name: string; data: Uint8Array }[] = []
      for (const [index, page] of list.entries()) {
        const size = info.pages[page]
        let width = Math.round((size.width * settings.dpi) / 72)
        if (width * Math.round((size.height * settings.dpi) / 72) > MAX_PIXELS) width = Math.floor(Math.sqrt(MAX_PIXELS * (size.width / size.height)))
        const bitmap = await engine.renderPage(info.engineId, page, width, 2).promise
        try {
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
          const context = canvas.getContext('2d')!
          // Pages are white paper, and JPEG has no transparency.
          context.fillStyle = '#fff'
          context.fillRect(0, 0, canvas.width, canvas.height)
          context.drawImage(bitmap, 0, 0)
          const blob = await canvas.convertToBlob(
            settings.imageFormat === 'png' ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 }
          )
          files.push({
            name: `${name} - page ${String(page + 1).padStart(digits, '0')}.${settings.imageFormat === 'png' ? 'png' : 'jpg'}`,
            data: new Uint8Array(await blob.arrayBuffer())
          })
        } finally {
          bitmap.close()
        }
        progress((index + 1) / list.length)
      }
      const saved = await window.api.exportFilesToFolder(files)
      return { ok: true, summary: saved ? { what: `${saved.written} ${saved.written === 1 ? 'image' : 'images'}`, where: saved.folder } : null }
    }

    progress(0.1)
    let data: Uint8Array
    let report: ExportReport | undefined
    if (settings.kind === 'docx-word') {
      if (info.security.encrypted) {
        return { ok: false, message: 'Word export needs a file without a password. Remove password protection in Protect > Protect with password, then try again.' }
      }
      const pdf = new Uint8Array(await engine.save(info.engineId))
      const result = await window.api.pdfToWord(bufferOf(pdf))
      if ('error' in result) return { ok: false, message: result.error.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') }
      data = result.data
    } else {
      const result = await engine.exportDocument(info.engineId, {
        format: settings.kind as 'docx' | 'xlsx' | 'pptx' | 'txt',
        pages,
        slides: settings.slides,
        includeImages: settings.includeImages
      })
      data = new Uint8Array(result.data)
      report = result.report
    }
    progress(0.9)
    const extension = settings.kind === 'docx-word' ? 'docx' : settings.kind
    const saved = await window.api.exportFile({ suggestedName: `${name}.${extension}`, data })
    return { ok: true, summary: saved ? { what: saved.name, where: saved.path, report } : null }
  } catch (error) {
    return { ok: false, message: (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '') }
  }
}
