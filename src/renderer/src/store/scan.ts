import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import type { ImagePage, ImagesToPdfOptions } from '../engine/types'
import { openBytes } from './documents'
import { useWorkspace } from './workspace'

// Pages that come from a scanner or from image files wait in a list until they are made into a PDF.

export interface StagedPage {
  id: number
  name: string
  /** The page as a JPEG, ready to embed. */
  data: ArrayBuffer
  width: number
  height: number
  dpi: number
  /** A small preview, as an object URL. */
  preview: string
}

interface ScanDialogState {
  open: boolean
  staged: StagedPage[]
  /** A tab whose text is to be recognized: the dialog opens straight on that step. */
  recognizeTab: string | null
}

export const useScanDialog = create<ScanDialogState>(() => ({ open: false, staged: [], recognizeTab: null }))

export const openScanDialog = (): void => useScanDialog.setState({ open: true, recognizeTab: null })

/** Opens the text recognition step for a document that is already open. */
export const openRecognizeDialog = (tabId: string): void => useScanDialog.setState({ open: true, recognizeTab: tabId })

export function closeScanDialog(): void {
  for (const page of useScanDialog.getState().staged) URL.revokeObjectURL(page.preview)
  useScanDialog.setState({ open: false, staged: [], recognizeTab: null })
}

const DEFAULT_DPI = 150
const JPEG_QUALITY = 0.9
const PREVIEW_WIDTH = 96

/** The resolution recorded in a PNG (pHYs chunk) or JPEG (JFIF header), or the default when there is none. */
export function imageDpi(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let dpi = 0
  if (bytes.length > 33 && view.getUint32(0) === 0x89504e47) {
    let offset = 8
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset)
      const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8))
      if (type === 'pHYs' && length === 9 && view.getUint8(offset + 16) === 1) {
        dpi = (view.getUint32(offset + 8) * 0.0254)
        break
      }
      if (type === 'IDAT') break
      offset += 12 + length
    }
  } else if (bytes.length > 20 && view.getUint16(0) === 0xffd8 && view.getUint16(2) === 0xffe0) {
    // JFIF: units (1 = dots per inch, 2 = per centimetre), then horizontal density.
    const units = view.getUint8(13)
    const density = view.getUint16(14)
    if (units === 1) dpi = density
    else if (units === 2) dpi = density * 2.54
  }
  return dpi >= 50 && dpi <= 1200 ? Math.round(dpi) : DEFAULT_DPI
}

let nextId = 1

/** Decodes any image Chromium can read and makes it a staged JPEG page (on white, since JPEG has no transparency). */
export async function stageImage(name: string, bytes: Uint8Array): Promise<StagedPage> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]))
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    if (!blob) throw new Error('This image couldn’t be processed. Try a PNG or JPEG file.')

    const preview = document.createElement('canvas')
    preview.width = PREVIEW_WIDTH
    preview.height = Math.max(1, Math.round((bitmap.height * PREVIEW_WIDTH) / bitmap.width))
    preview.getContext('2d')!.drawImage(canvas, 0, 0, preview.width, preview.height)
    const previewBlob = await new Promise<Blob | null>((resolve) => preview.toBlob(resolve, 'image/jpeg', 0.7))

    return {
      id: nextId++,
      name,
      data: await blob.arrayBuffer(),
      width: bitmap.width,
      height: bitmap.height,
      dpi: imageDpi(bytes),
      preview: URL.createObjectURL(previewBlob ?? blob)
    }
  } finally {
    bitmap.close()
  }
}

function fail(error: unknown, what: string): void {
  const message = error instanceof Error ? error.message : String(error)
  useWorkspace.getState().notify('error', `${what} (${message})`)
}

async function addFiles(files: { name: string; data: Uint8Array }[]): Promise<number> {
  const added: StagedPage[] = []
  for (const file of files) {
    try {
      added.push(await stageImage(file.name, file.data))
    } catch (error) {
      fail(error, `Couldn’t read ${file.name}. Make sure it’s a supported image and try again.`)
    }
  }
  if (added.length > 0) useScanDialog.setState((state) => ({ staged: [...state.staged, ...added] }))
  return added.length
}

/** Asks for image files and adds them to the list. */
export async function addImageFiles(): Promise<void> {
  const files = await window.api.openImagesDialog()
  if (files.length > 0) await addFiles(files)
}

/** Opens the Windows scan dialog and adds the scanned page to the list. Resolves to an error message, or null. */
export async function scanPage(): Promise<string | null> {
  const result = await window.api.scanPage()
  if ('cancelled' in result) return null
  if ('error' in result) return result.error
  const count = await addFiles([{ name: `Scan ${useScanDialog.getState().staged.length + 1}`, data: result.data }])
  return count === 0 ? 'Folio couldn’t read the scan. Try scanning again.' : null
}

export function removeStaged(id: number): void {
  const page = useScanDialog.getState().staged.find((candidate) => candidate.id === id)
  if (page) URL.revokeObjectURL(page.preview)
  useScanDialog.setState((state) => ({ staged: state.staged.filter((candidate) => candidate.id !== id) }))
}

let counter = 0

/** Builds a PDF from the listed pages and opens it in a new tab. Resolves to the tab, or null on failure. */
export async function createPdfFromStaged(options: ImagesToPdfOptions): Promise<string | null> {
  const { staged } = useScanDialog.getState()
  if (staged.length === 0) return null
  try {
    const images: ImagePage[] = staged.map(({ data, width, height, dpi }) => ({ data, width, height, dpi }))
    const bytes = await getEngine().imagesToPdf(images, options)
    const name = counter++ === 0 ? 'Scan.pdf' : `Scan ${counter}.pdf`
    const tabId = await openBytes(name, bytes)
    for (const page of staged) URL.revokeObjectURL(page.preview)
    useScanDialog.setState({ staged: [] })
    return tabId
  } catch (error) {
    fail(error, 'Couldn’t make the PDF. Try again.')
    return null
  }
}
