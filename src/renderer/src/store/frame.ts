import { createElement, useEffect } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { create } from 'zustand'
import { PDF_FORM_FIELD_TYPE } from '@embedpdf/models'
import { getEngine } from '../engine/pdfiumEngine'
import { SignatureOverlay, sameField, verdictOf } from '../viewer/SignatureOverlay'
import { startJob } from './activity'
import { loadAllMarkup, useMarkup } from './markup'
import { useSignatures } from './signing'
import { useWorkspace } from './workspace'

/** Window-level view state of the document frame: full screen, read mode, and printing. */
export const useWindowState = create<{ fullScreen: boolean }>(() => ({ fullScreen: false }))

/** Keeps `fullScreen` in step with the window; mount once. */
export function useWindowSync(): void {
  useEffect(() => window.api.onFullScreenChanged((on) => useWindowState.setState({ fullScreen: on })), [])
}

export function toggleFullScreen(): void {
  window.api.setFullScreen(!useWindowState.getState().fullScreen)
}

/** Read mode shows only the document; it also leaves any left panel closed. Esc brings the bars back. */
export function setReadMode(tabId: string, on: boolean): void {
  useWorkspace.getState().patchView(tabId, { readMode: on })
}

const PRINT_DPI = 150
const MAX_PRINT_PIXELS = 16_000_000

/**
 * Paints over a page picture what Acrobat shows (and prints) in a signed field once it has checked the signature: a green
 * check and "Signature valid", or a red cross. The mark is not in the PDF, so the picture of the page has to be given it.
 */
async function drawSignatureMarks(context: OffscreenCanvasRenderingContext2D, tabId: string, page: number, scale: number): Promise<void> {
  if (useWorkspace.getState().documents[tabId]?.rotated?.[page]) return
  const { reports, looks } = useSignatures.getState()
  for (const widget of useMarkup.getState().docs[tabId]?.pages[page]?.widgets ?? []) {
    if (widget.field.type !== PDF_FORM_FIELD_TYPE.SIGNATURE) continue
    if (widget.flags?.some((flag) => flag === 'hidden' || flag === 'noView' || flag === 'invisible')) continue
    const report = (reports[tabId] ?? []).find((candidate) => sameField(candidate, widget.field))
    const look = (looks[tabId] ?? []).find((candidate) => sameField(candidate, widget.field))
    const verdict = report ? verdictOf(report) : null
    if (!look || !verdict) continue
    const width = Math.max(1, Math.round(widget.rect.size.width * scale))
    const height = Math.max(1, Math.round(widget.rect.size.height * scale))
    const svg = renderToStaticMarkup(createElement(SignatureOverlay, { look, verdict, highlight: false, size: { width, height } }))
    const image = new Image()
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    try {
      await image.decode()
    } catch {
      continue // The page prints as the file draws it.
    }
    context.drawImage(image, widget.rect.origin.x * scale, widget.rect.origin.y * scale, width, height)
  }
}

/** Renders the pages to pictures and hands them to the system print dialog. */
export async function renderPrintPages(tabId: string): Promise<{ image: string; widthPt: number; heightPt: number }[]> {
  const info = useWorkspace.getState().documents[tabId]
  const pages: { image: string; widthPt: number; heightPt: number }[] = []
  if (!info) return pages
  const engine = getEngine()
  await loadAllMarkup(tabId)
  for (let page = 0; page < info.pageCount; page++) {
    const size = info.pages[page]
    let width = Math.round((size.width * PRINT_DPI) / 72)
    if (width * Math.round((size.height * PRINT_DPI) / 72) > MAX_PRINT_PIXELS) width = Math.floor(Math.sqrt(MAX_PRINT_PIXELS * (size.width / size.height)))
    const bitmap = await engine.renderPage(info.engineId, page, width, 2).promise
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')!
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0)
      await drawSignatureMarks(context, tabId, page, canvas.width / size.width)
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
      pages.push({ image: `data:image/jpeg;base64,${btoa(binary)}`, widthPt: size.width, heightPt: size.height })
    } finally {
      bitmap.close()
    }
  }
  return pages
}

export async function printDocument(tabId: string): Promise<void> {
  const { documents, notify } = useWorkspace.getState()
  const info = documents[tabId]
  if (!info) return
  notify('info', 'Preparing pages to print…')
  const job = startJob(`Printing ${info.name}`, { tabId })
  try {
    const pages = await renderPrintPages(tabId)
    job.update(null, 'Waiting for the print dialog')
    const result = await window.api.printPages({ title: info.name, pages })
    if (!result.ok) {
      notify('error', `Couldn’t print ${info.name}. Check your printer and try again.${result.reason ? ` (${result.reason})` : ''}`)
      job.fail(result.reason ?? 'Couldn’t print. Check your printer and try again.')
    } else job.done('Sent to the printer')
  } catch (error) {
    notify('error', `Couldn’t print ${info.name}. Check your printer and try again. (${String(error)})`)
    job.fail(String(error))
  }
}
