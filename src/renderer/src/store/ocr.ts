import type { OcrPage } from '@shared/ipc'
import { getEngine } from '../engine/pdfiumEngine'
import type { TextLayerPage } from '../engine/types'
import { startJob } from './activity'
import { runChange } from './pages'
import { guard } from './permissions'
import { failed, type Outcome } from './security'
import { useWorkspace } from './workspace'

// Making a scanned document searchable: each page is drawn at about 300 dpi, Windows reads the
// words and where they are, and the words are added back as invisible text over the page.

const OCR_DPI = 300
const MAX_SIDE = 4000
const MIN_WIDTH = 800
/** Pages are read in small groups so only a few page images are in memory at once. */
const BATCH = 6

export interface OcrSettings {
  /** A Windows language tag such as "en-US"; '' uses the user's own languages. */
  language: string
  /** Leave pages that already have text alone. */
  skipPagesWithText: boolean
  /** Zero-based pages to read, or null for every page. */
  pages: number[] | null
}

export interface OcrSummary {
  words: number
  pages: number
  skipped: number
}

/** Languages Windows can read, looked up once. */
let languages: Promise<string[]> | null = null
export const ocrLanguages = (): Promise<string[]> => (languages ??= window.api.ocrLanguages())

async function pagePng(docId: number, page: number, pointsWide: number, pointsHigh: number): Promise<Uint8Array> {
  const longSide = Math.max(pointsWide, pointsHigh)
  const scale = Math.min(OCR_DPI / 72, MAX_SIDE / longSide)
  const width = Math.max(MIN_WIDTH, Math.round(pointsWide * scale))
  const bitmap = await getEngine().renderPage(docId, page, width, 2).promise
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    bitmap.close()
  }
}

/**
 * Reads the text on a tab's pages and adds it as an invisible layer. Undo takes it away again.
 * `progress` gets a number from 0 to 1; `cancelled` is checked between pages.
 */
export async function recognizeTab(
  tabId: string,
  settings: OcrSettings,
  progress: (fraction: number) => void,
  cancelled: () => boolean
): Promise<Outcome<{ summary: OcrSummary }>> {
  const name = useWorkspace.getState().documents[tabId]?.name ?? 'the document'
  const job = startJob(`Recognizing text in ${name}`, { tabId, cancellable: true })
  try {
    const outcome = await recognizeNow(
      tabId,
      settings,
      (fraction) => {
        progress(fraction)
        job.update(fraction)
      },
      () => cancelled() || job.isCancelled()
    )
    job.finish(outcome.ok ? { ...outcome, message: `${outcome.summary.words} ${outcome.summary.words === 1 ? 'word' : 'words'} on ${outcome.summary.pages} ${outcome.summary.pages === 1 ? 'page' : 'pages'}` } : outcome)
    return outcome
  } catch (error) {
    job.fail(error instanceof Error ? error.message : String(error))
    throw error
  }
}

async function recognizeNow(
  tabId: string,
  settings: OcrSettings,
  progress: (fraction: number) => void,
  cancelled: () => boolean
): Promise<Outcome<{ summary: OcrSummary }>> {
  if (!guard(tabId, 'modify')) return { ok: false, message: 'The document owner has turned off editing. Open Protect > Protect with password and enter the owner password to unlock.' }
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return { ok: false, message: 'This document was closed. Reopen it and try again.' }
  const engine = getEngine()

  const wanted = settings.pages ?? Array.from({ length: info.pageCount }, (_, index) => index)
  const targets: number[] = []
  let skipped = 0
  for (const page of wanted) {
    if (settings.skipPagesWithText && (await engine.getPageText(info.engineId, page)).some((line) => line.text.trim())) skipped++
    else targets.push(page)
  }
  if (targets.length === 0) {
    return { ok: true, summary: { words: 0, pages: 0, skipped } }
  }

  const layers: TextLayerPage[] = []
  let done = 0
  const stopListening = window.api.onOcrProgress((count) => progress((done + count) / targets.length))
  try {
    for (let start = 0; start < targets.length; start += BATCH) {
      if (cancelled()) return { ok: false, message: 'Canceled', code: 'cancelled' }
      const batch = targets.slice(start, start + BATCH)
      const images: Uint8Array[] = []
      for (const page of batch) {
        const size = info.pages[page]
        images.push(await pagePng(info.engineId, page, size.width, size.height))
      }
      let result: { pages: OcrPage[] }
      try {
        result = await window.api.ocrRun(images, settings.language)
      } catch (error) {
        const message = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') : String(error)
        if (message.includes('cancelled')) return { ok: false, message: 'Canceled', code: 'cancelled' }
        return {
          ok: false,
          message: message.includes('no-engine')
            ? 'No text recognition language is installed in Windows. Open Windows Settings > Time & language > Language & region, add a language, and try again.'
            : message
        }
      }
      batch.forEach((page, index) => {
        const read = result.pages[index]
        const size = info.pages[page]
        const sx = size.width / read.width
        const sy = size.height / read.height
        layers.push({
          page,
          words: read.words.map((word) => ({
            text: word.text,
            x: word.x * sx,
            y: word.y * sy,
            width: word.width * sx,
            height: word.height * sy
          }))
        })
      })
      done += batch.length
      progress(done / targets.length)
    }
  } finally {
    stopListening()
  }

  let placed = 0
  let protectionRemoved = false
  const error = await runChange(tabId, 'Recognize text', async (before, current) => {
    const added = await engine.addTextLayer({ data: before, password: current.password }, layers)
    placed = added.placed
    protectionRemoved = added.protectionRemoved
    return { data: added.data, password: added.protectionRemoved ? '' : current.password }
  })
  if (error) return failed(error)
  if (protectionRemoved) {
    useWorkspace
      .getState()
      .notify('warning', 'Password protection was removed from this file. To add it back, choose Protect before you save.')
  }
  return { ok: true, summary: { words: placed, pages: layers.length, skipped } }
}
