/// <reference lib="webworker" />
import { init, type WrappedPdfiumModule } from '@embedpdf/pdfium'
import { PdfiumNative } from '@embedpdf/engines/pdfium'
import {
  PdfActionType,
  PdfAnnotationSubtype,
  type PdfAnnotationObject,
  type PdfBookmarkObject,
  type PdfDocumentObject,
  type PdfPageObject,
  type Rect
} from '@embedpdf/models'
import type { PDFDocument } from 'pdf-lib'
import { addBackground, addButton, addFormField, removeFormFields, addLink, addPicture, addSignatureFieldTo, removeLink, editOutline, stampText, addTextLayer as drawTextLayer, imagesToPdf as buildImagesPdf, stampAppearancePdf, turnFieldText } from './pdfBuild'
import { compressStreams } from './compress'
import { checkPdfA, makePdfA } from './pdfa'
import {
  analyzePage,
  buildLines,
  bodySizeOf,
  familyOf,
  type ContentImage,
  type ContentWord,
  type PageContent
} from './export/layout'
import { writeDocx, writePptx, writeText, writeXlsx, type PageBlocks } from './export/writers'
import {
  inspectHiddenData,
  loadForCleaning,
  pruneUnreachable,
  removeHiddenData,
  removeOrphanFields,
  saveCleaned
} from './hiddenData'
import { readSignatureFields } from './signatureLook'
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url'
import type { WorkerRequest, WorkerResponse, WorkerResult } from './protocol'
import {
  PdfError,
  type CleanReport,
  type CompressOptions,
  type CompressReport,
  type ExportOptions,
  type DocumentWords,
  type OutlineItem,
  type PdfAReport,
  type TextBlock,
  type ArtifactInfo,
  type ImageEdit,
  type ObjectEdit,
  type LaidSegment,
  type PageObject,
  type BlockParagraph,
  type TextRunInfo,
  type PageLink,
  type AttachmentInfo,
  type AttachmentChange,
  type TextEdit,
  type PageShape,
  type NewImage,
  type LiveFill,
  type PageImage,
  type ExportReport,
  type TextLayerPage,
  type DocumentMeta,
  type HiddenInspection,
  type HiddenOptions,
  type MergeSource,
  type OpenResult,
  type PageOperation,
  type PdfSource,
  type PageRect,
  type PageSize,
  type ProtectRequest,
  type RedactOptions,
  type SearchMatch,
  type SearchResult,
  type SecurityInfo,
  type TextLine
} from './types'

const FPDF_ANNOT = 0x01
const FPDF_ERR_PASSWORD = 4
const FPDF_MATCHCASE = 0x01
const MAX_RENDER_PIXELS = 40_000_000
const DEFAULT_PAGE: PageSize = { width: 612, height: 792 }
/** FPDF_PageToDevice returns integers, so ask for sixteenths of a point. */
const DEVICE_UNITS = 16
const META_KEYS = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate'] as const

interface LoadedDocument {
  /** Raw FPDF_DOCUMENT pointer, shared with the PdfiumNative that owns the file. */
  handle: number
  /** The EmbedPDF document, used for annotations, forms and saving. */
  doc: PdfDocumentObject
  pages: PageSize[]
}

type RenderRequest = Extract<WorkerRequest, { type: 'render' }>
type SearchRequest = Extract<WorkerRequest, { type: 'search' }>

interface Engine {
  pdfium: WrappedPdfiumModule
  /** EmbedPDF's high-level executor: opens, edits and saves documents. */
  native: PdfiumNative
}

/** A document's context in PdfiumNative's private cache: its pointer, and the pages it keeps loaded. */
interface NativeContext {
  docPtr: number
  /** Loads (or reuses) a page; call `release()` when done. */
  acquirePage(index: number): { pagePtr: number; release(): void; withFormHandle<T>(use: (formHandle: number) => T): T | undefined }
}

/** The part of PdfiumNative's private document cache that we read to share its document pointer. */
interface NativeInternals {
  cache: { getContext(id: string): NativeContext | undefined }
}

let modulePromise: Promise<Engine> | null = null
const documents = new Map<number, LoadedDocument>()
let nextDocId = 1

function loadModule(): Promise<Engine> {
  modulePromise ??= (async () => {
    try {
      const wasmBinary = await (await fetch(wasmUrl)).arrayBuffer()
      const pdfium = await init({ wasmBinary } as never)
      // The constructor initialises PDFium. fontFallback: null keeps the engine offline.
      const native = new PdfiumNative(pdfium, { fontFallback: null })
      return { pdfium, native }
    } catch (error) {
      modulePromise = null
      throw new PdfError('init', `Folio couldn’t start its PDF engine. Restart Folio and try again. (${String(error)})`)
    }
  })()
  return modulePromise
}

async function getPdfium(): Promise<WrappedPdfiumModule> {
  return (await loadModule()).pdfium
}

/** Emscripten reassigns HEAPU8 when memory grows, so always read it fresh. */
function heap(pdfium: WrappedPdfiumModule): Uint8Array {
  return (pdfium.pdfium as unknown as { HEAPU8: Uint8Array }).HEAPU8
}

function getDocument(docId: number): LoadedDocument {
  const document = documents.get(docId)
  if (!document) throw new PdfError('render', 'This document was closed. Reopen it and try again.')
  return document
}

function readMeta(pdfium: WrappedPdfiumModule, handle: number): DocumentMeta {
  const capacity = 4096
  const buffer = pdfium.pdfium.wasmExports.malloc(capacity)
  const meta: DocumentMeta = {}
  try {
    for (const key of META_KEYS) {
      const bytes = pdfium.FPDF_GetMetaText(handle, key, buffer, capacity)
      if (bytes <= 2) continue
      const value = pdfium.pdfium.UTF16ToString(buffer).trim()
      if (value) meta[key] = value
    }
  } finally {
    pdfium.pdfium.wasmExports.free(buffer)
  }
  return meta
}

/** PdfiumNative rejects tasks with `{ reason: { code, message } }`. */
function taskReason(error: unknown): { code: number; message: string } | null {
  const reason = (error as { reason?: { code?: unknown; message?: unknown } } | null)?.reason
  return reason && typeof reason.code === 'number'
    ? { code: reason.code, message: String(reason.message ?? '') }
    : null
}

/** Opens PDF bytes in PdfiumNative, turning its failures into our own error codes. */
async function openNative(
  native: PdfiumNative,
  id: string,
  data: ArrayBuffer,
  password: string
): Promise<PdfDocumentObject> {
  try {
    return await native.openDocumentBuffer({ id, content: data }, { password }).toPromise()
  } catch (error) {
    const reason = taskReason(error)
    if (reason?.code === FPDF_ERR_PASSWORD) {
      throw new PdfError(
        password ? 'wrong-password' : 'password-required',
        password ? 'That password isn’t correct. Try again.' : 'This document is password protected. Enter the password to open it.'
      )
    }
    throw new PdfError('invalid', 'Folio can’t open this file. It isn’t a valid PDF, or it’s damaged. Try another copy.')
  }
}

async function openDocument(data: ArrayBuffer, password: string): Promise<OpenResult> {
  const { pdfium, native } = await loadModule()
  const { malloc, free } = pdfium.pdfium.wasmExports

  const docId = nextDocId++
  const id = String(docId)
  const doc = await openNative(native, id, data, password)

  const handle = (native as unknown as NativeInternals).cache.getContext(id)?.docPtr
  if (!handle) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')

  const pages: PageSize[] = []
  const out = malloc(8)
  try {
    for (let index = 0; index < doc.pageCount; index++) {
      if (pdfium.FPDF_GetPageSizeByIndexF(handle, index, out)) {
        pages.push({
          width: pdfium.pdfium.getValue(out, 'float'),
          height: pdfium.pdfium.getValue(out + 4, 'float')
        })
      } else {
        pages.push(DEFAULT_PAGE)
      }
    }
  } finally {
    free(out)
  }

  documents.set(docId, { handle, doc, pages })
  return {
    docId,
    pageCount: doc.pageCount,
    pages,
    meta: readMeta(pdfium, handle),
    rotated: doc.pages.map((page) => page.rotation !== 0),
    security: { encrypted: doc.isEncrypted, ownerUnlocked: doc.isOwnerUnlocked, permissions: doc.permissions }
  }
}

async function renderPage(request: RenderRequest): Promise<ImageBitmap> {
  const pdfium = await getPdfium()
  const document = documents.get(request.docId)
  const size = document?.pages[request.pageIndex]
  if (!document || !size) throw new PdfError('render', 'This page isn’t available any more. Reopen the document and try again.')

  const aspect = size.height / size.width
  let width = Math.max(1, Math.round(request.width))
  let height = Math.max(1, Math.round(width * aspect))
  if (width * height > MAX_RENDER_PIXELS) {
    width = Math.floor(Math.sqrt(MAX_RENDER_PIXELS / aspect))
    height = Math.max(1, Math.round(width * aspect))
  }

  const documentPage = document.doc.pages[request.pageIndex]

  // Only a box of the page: the same pixels a whole-page render gives there, for the cost of the box. A turned page, or one
  // too big to render whole at this width, is left to the caller, which renders it whole.
  if (request.region) {
    if (!documentPage || documentPage.rotation !== 0 || width !== Math.round(request.width)) throw new PdfError('render', 'This page can’t be repainted in part.')
    const { native } = await loadModule()
    // The whole page is drawn with one scale across and another down (its height is rounded to whole pixels), so the box is
    // asked for with those same two, or its pixels would sit a fraction of a pixel off those round it.
    const scale = width / documentPage.size.width
    const down = height / documentPage.size.height
    const box = request.region
    const area = { origin: { x: box.x / scale, y: box.y / down }, size: { width: box.width / scale, height: box.height / down } }
    const part = await native.renderPageRect(document.doc, documentPage, area, { scaleFactor: scale, dpr: 1, withAnnotations: true, withForms: true }).toPromise()
    if (part.width !== box.width || part.height !== box.height) throw new PdfError('render', 'This page can’t be repainted in part.')
    return createImageBitmap(new ImageData(part.data, part.width, part.height))
  }

  // PDFium's plain page render skips form fields. EmbedPDF's renderer draws them too, so use it
  // whenever the page is unrotated (it works in unrotated page coordinates).
  if (documentPage && documentPage.rotation === 0) {
    const { native } = await loadModule()
    const image = await native
      .renderPageRaw(document.doc, documentPage, {
        scaleFactor: width / documentPage.size.width,
        dpr: 1,
        withAnnotations: true,
        withForms: true
      })
      .toPromise()
    return createImageBitmap(new ImageData(image.data, image.width, image.height))
  }

  // Turned pages: PDFium applies the page's /Rotate itself when asked to fill the displayed size. The
  // page comes from PdfiumNative's cache, the same copy annotation and form edits are made on.
  const { native } = await loadModule()
  const context = (native as unknown as NativeInternals).cache.getContext(document.doc.id)
  if (!context) throw new PdfError('render', 'This page isn’t available any more. Reopen the document and try again.')
  const pageContext = context.acquirePage(request.pageIndex)
  const page = pageContext.pagePtr
  // BGRx bitmap with a white background.
  const bitmap = pdfium.FPDFBitmap_Create(width, height, 0)
  if (!bitmap) {
    pageContext.release()
    throw new PdfError('render', 'Not enough memory to show this page. Close other tabs or apps, or zoom out, and try again.')
  }
  try {
    pdfium.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff)
    pdfium.FPDF_RenderPageBitmap(bitmap, page, 0, 0, width, height, 0, FPDF_ANNOT)
    // Form fields are drawn by the form filler, on top of the page.
    pageContext.withFormHandle((formHandle) => pdfium.FPDF_FFLDraw(formHandle, bitmap, page, 0, 0, width, height, 0, FPDF_ANNOT))

    const pixels = pdfium.FPDFBitmap_GetBuffer(bitmap)
    const stride = pdfium.FPDFBitmap_GetStride(bitmap)
    const source = heap(pdfium)
    const rgba = new Uint8ClampedArray(width * height * 4)
    const out = new Uint32Array(rgba.buffer)
    for (let y = 0; y < height; y++) {
      const row = new Uint32Array(source.buffer, pixels + y * stride, width)
      const base = y * width
      for (let x = 0; x < width; x++) {
        const v = row[x]
        // BGRA -> RGBA, opaque.
        out[base + x] = ((v & 0xff) << 16) | (v & 0xff00) | ((v >>> 16) & 0xff) | 0xff000000
      }
    }
    return await createImageBitmap(new ImageData(rgba, width, height))
  } finally {
    pdfium.FPDFBitmap_Destroy(bitmap)
    pageContext.release()
  }
}

// --- Text and search --------------------------------------------------------

/**
 * Converts page-space points (origin bottom-left, unrotated) into displayed
 * points (origin top-left, rotation applied) for one page.
 */
function createPageMapper(pdfium: WrappedPdfiumModule, page: number, size: PageSize) {
  const sizeX = Math.round(size.width * DEVICE_UNITS)
  const sizeY = Math.round(size.height * DEVICE_UNITS)
  const out = pdfium.pdfium.wasmExports.malloc(8)
  const point = (x: number, y: number): [number, number] => {
    pdfium.FPDF_PageToDevice(page, 0, 0, sizeX, sizeY, 0, x, y, out, out + 4)
    return [
      pdfium.pdfium.getValue(out, 'i32') / DEVICE_UNITS,
      pdfium.pdfium.getValue(out + 4, 'i32') / DEVICE_UNITS
    ]
  }
  return {
    /** A box given by its page-space edges, as a displayed rectangle. */
    rect(left: number, top: number, right: number, bottom: number): PageRect {
      const [x1, y1] = point(left, top)
      const [x2, y2] = point(right, bottom)
      return {
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1)
      }
    },
    /** A point given in page space, as a displayed point. */
    point,
    free: () => pdfium.pdfium.wasmExports.free(out)
  }
}

async function getPageText(docId: number, pageIndex: number): Promise<TextLine[]> {
  const pdfium = await getPdfium()
  const document = getDocument(docId)
  const size = document.pages[pageIndex]
  const page = pdfium.FPDF_LoadPage(document.handle, pageIndex)
  if (!page || !size) throw new PdfError('render', 'Couldn’t load this page. Try again, or reopen the document.')
  const textPage = pdfium.FPDFText_LoadPage(page)
  const { malloc, free } = pdfium.pdfium.wasmExports
  const box = malloc(32)
  const mapper = createPageMapper(pdfium, page, size)
  const lines: TextLine[] = []
  try {
    const count = textPage ? pdfium.FPDFText_CountChars(textPage) : 0
    let current: { text: string; left: number; right: number; top: number; bottom: number } | null = null
    const flush = (): void => {
      if (current && current.text.trim().length > 0) {
        lines.push({
          text: current.text,
          x: current.left,
          y: current.top,
          width: current.right - current.left,
          height: current.bottom - current.top
        })
      }
      current = null
    }

    for (let index = 0; index < count; index++) {
      const code = pdfium.FPDFText_GetUnicode(textPage, index)
      if (code === 0) continue
      if (code === 10 || code === 13) {
        flush()
        continue
      }
      const char = String.fromCodePoint(code)
      const ok = pdfium.FPDFText_GetCharBox(textPage, index, box, box + 8, box + 16, box + 24)
      const getValue = pdfium.pdfium.getValue
      const rect = ok
        ? mapper.rect(
            getValue(box, 'double'), // left
            getValue(box + 24, 'double'), // top
            getValue(box + 8, 'double'), // right
            getValue(box + 16, 'double') // bottom
          )
        : null
      if (!rect || (rect.width <= 0 && rect.height <= 0)) {
        // Generated characters (such as inserted spaces) have no box of their own.
        if (current) current.text += char
        continue
      }

      const left = rect.x
      const right = rect.x + rect.width
      const top = rect.y
      const bottom = rect.y + rect.height
      if (current) {
        const lineHeight = Math.max(current.bottom - current.top, bottom - top)
        const centreShift = Math.abs((top + bottom) / 2 - (current.top + current.bottom) / 2)
        const jumpedBack = left < current.right - 2 * lineHeight
        if (centreShift > 0.6 * lineHeight || jumpedBack) flush()
      }
      if (current) {
        current.text += char
        current.left = Math.min(current.left, left)
        current.right = Math.max(current.right, right)
        current.top = Math.min(current.top, top)
        current.bottom = Math.max(current.bottom, bottom)
      } else {
        current = { text: char, left, right, top, bottom }
      }
    }
    flush()
  } finally {
    mapper.free()
    free(box)
    if (textPage) pdfium.FPDFText_ClosePage(textPage)
    pdfium.FPDF_ClosePage(page)
  }
  return lines
}

// --- Links and attachments ------------------------------------------------------------

const ACTION_GOTO = 1
const ACTION_URI = 3

/** The links on a page and where they go. */
async function getPageLinks(docId: number, pageIndex: number): Promise<PageLink[]> {
  const pdfium = await getPdfium()
  const document = getDocument(docId)
  const size = document.pages[pageIndex]
  const page = pdfium.FPDF_LoadPage(document.handle, pageIndex)
  if (!page || !size) throw new PdfError('render', 'Couldn’t load this page. Try again, or reopen the document.')
  const { malloc, free } = pdfium.pdfium.wasmExports
  const getValue = pdfium.pdfium.getValue
  const position = malloc(4)
  const found = malloc(4)
  const box = malloc(16)
  const mapper = createPageMapper(pdfium, page, size)
  const links: PageLink[] = []
  try {
    pdfium.pdfium.setValue(position, 0, 'i32')
    for (let guard = 0; guard < 5000 && pdfium.FPDFLink_Enumerate(page, position, found); guard++) {
      const link = getValue(found, 'i32')
      if (!pdfium.FPDFLink_GetAnnotRect(link, box)) continue
      // FS_RECTF is left, top, right, bottom.
      const rect = mapper.rect(getValue(box, 'float'), getValue(box + 4, 'float'), getValue(box + 8, 'float'), getValue(box + 12, 'float'))
      if (rect.width < 1 || rect.height < 1) continue
      const entry: PageLink = { rect }
      // The style this app gave the link, kept as "underline:0563c1" in a key of the annotation's own (PDFium cannot read the
      // border style or colour of a link; other programs' borders are not read).
      const annotation = pdfium.FPDFLink_GetAnnot(page, link)
      if (annotation) {
        try {
          const bytes = pdfium.FPDFAnnot_GetStringValue(annotation, 'PsLinkStyle', 0, 0)
          if (bytes > 2 && bytes < 64) {
            const text = malloc(bytes)
            try {
              pdfium.FPDFAnnot_GetStringValue(annotation, 'PsLinkStyle', text, bytes)
              const match = /^(underline|box):([0-9a-f]{6})$/i.exec(readUtf16(pdfium, text, bytes))
              if (match) entry.style = { kind: match[1].toLowerCase() as 'underline' | 'box', color: parseInt(match[2], 16) }
            } finally {
              free(text)
            }
          }
        } finally {
          pdfium.FPDFPage_CloseAnnot(annotation)
        }
      }
      const action = pdfium.FPDFLink_GetAction(link)
      let destination = 0
      if (action) {
        const kind = pdfium.FPDFAction_GetType(action)
        if (kind === ACTION_URI) {
          const length = pdfium.FPDFAction_GetURIPath(document.handle, action, 0, 0)
          if (length > 0 && length < 4096) {
            const text = malloc(length)
            try {
              pdfium.FPDFAction_GetURIPath(document.handle, action, text, length)
              entry.url = pdfium.pdfium.UTF8ToString(text)
            } finally {
              free(text)
            }
          }
        } else if (kind === ACTION_GOTO) {
          destination = pdfium.FPDFAction_GetDest(document.handle, action)
        }
      } else {
        destination = pdfium.FPDFLink_GetDest(document.handle, link)
      }
      if (destination) {
        const target = pdfium.FPDFDest_GetDestPageIndex(document.handle, destination)
        if (target >= 0) entry.page = target
      }
      links.push(entry)
    }
  } finally {
    mapper.free()
    free(position)
    free(found)
    free(box)
    pdfium.FPDF_ClosePage(page)
  }
  return links
}

/** A UTF-16 string out of the module's memory. */
function readUtf16(pdfium: WrappedPdfiumModule, pointer: number, bytes: number): string {
  const units = new Uint16Array(heap(pdfium).buffer, pointer, Math.max(0, bytes / 2 - 1))
  return String.fromCharCode(...units)
}

async function listAttachments(docId: number): Promise<AttachmentInfo[]> {
  const pdfium = await getPdfium()
  const { handle } = getDocument(docId)
  const { malloc, free } = pdfium.pdfium.wasmExports
  const out = malloc(8)
  const items: AttachmentInfo[] = []
  try {
    for (let index = 0, count = pdfium.FPDFDoc_GetAttachmentCount(handle); index < count; index++) {
      const attachment = pdfium.FPDFDoc_GetAttachment(handle, index)
      if (!attachment) continue
      const nameBytes = pdfium.FPDFAttachment_GetName(attachment, 0, 0)
      let name = `Attachment ${index + 1}`
      if (nameBytes > 2 && nameBytes < 2048) {
        const text = malloc(nameBytes)
        try {
          pdfium.FPDFAttachment_GetName(attachment, text, nameBytes)
          name = readUtf16(pdfium, text, nameBytes)
        } finally {
          free(text)
        }
      }
      pdfium.pdfium.setValue(out, 0, 'i32')
      pdfium.FPDFAttachment_GetFile(attachment, 0, 0, out)
      items.push({ name, size: pdfium.pdfium.getValue(out, 'i32') })
    }
  } finally {
    free(out)
  }
  return items
}

async function getAttachment(docId: number, index: number): Promise<Uint8Array> {
  const pdfium = await getPdfium()
  const { handle } = getDocument(docId)
  const { malloc, free } = pdfium.pdfium.wasmExports
  const out = malloc(8)
  try {
    const attachment = pdfium.FPDFDoc_GetAttachment(handle, index)
    if (!attachment) throw new PdfError('invalid', 'Couldn’t find that attachment. It may have been removed.')
    pdfium.pdfium.setValue(out, 0, 'i32')
    pdfium.FPDFAttachment_GetFile(attachment, 0, 0, out)
    const length = pdfium.pdfium.getValue(out, 'i32')
    const data = malloc(Math.max(1, length))
    try {
      if (!pdfium.FPDFAttachment_GetFile(attachment, data, length, out)) throw new PdfError('invalid', 'Couldn’t read that attachment. The file may be damaged.')
      return heap(pdfium).slice(data, data + length)
    } finally {
      free(data)
    }
  } finally {
    free(out)
  }
}

/** Attaches files to the document and takes attachments away. Removed ones are also cleared out of the file itself. */
async function editAttachments(source: PdfSource, change: AttachmentChange): Promise<ArrayBuffer> {
  const pdfium = await getPdfium()
  const temp = await openTemp(source)
  try {
    const { native, doc } = temp
    const context = (native as unknown as NativeInternals).cache.getContext(temp.id)
    if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
    const { malloc, free } = pdfium.pdfium.wasmExports
    for (const index of [...(change.remove ?? [])].sort((a, b) => b - a)) pdfium.FPDFDoc_DeleteAttachment(context.docPtr, index)
    for (const file of change.add ?? []) {
      const name = malloc((file.name.length + 1) * 2)
      const bytes = new Uint8Array(file.data)
      const data = malloc(Math.max(1, bytes.length))
      try {
        const view = new Uint16Array(heap(pdfium).buffer, name, file.name.length + 1)
        for (let i = 0; i < file.name.length; i++) view[i] = file.name.charCodeAt(i)
        view[file.name.length] = 0
        heap(pdfium).set(bytes, data)
        const attachment = pdfium.FPDFDoc_AddAttachment(context.docPtr, name)
        if (!attachment || !pdfium.FPDFAttachment_SetFile(attachment, context.docPtr, data, bytes.length)) throw new PdfError('invalid', `Couldn’t attach ${file.name}. Try again, or choose a different file.`)
      } finally {
        free(name)
        free(data)
      }
    }
    const saved = await native.saveAsCopy(doc).toPromise()
    if ((change.remove ?? []).length === 0) return saved
    // PDFium's save keeps what the document no longer refers to, so a removed file's bytes would stay in the file.
    const cleaned = await loadForCleaning(saved)
    pruneUnreachable(cleaned)
    return await saveCleaned(cleaned)
  } finally {
    await temp.close()
  }
}

// --- Pictures (for the editor) --------------------------------------------------

const PAGE_OBJECT_IMAGE = 3
const MIN_PICTURE = 4

/** The boxes of the pictures on a page, displayed points from the top-left. */
/** Whether a page object carries the mark Fill & Sign gives what it puts on a page. */
function isFillObject(pdfium: WrappedPdfiumModule, object: number, scratch: number): boolean {
  for (let index = 0; index < pdfium.FPDFPageObj_CountMarks(object); index++) {
    const mark = pdfium.FPDFPageObj_GetMark(object, index)
    if (mark && pdfium.FPDFPageObjMark_GetName(mark, scratch + 8, 64, scratch) && readUtf16(pdfium, scratch + 8, pdfium.pdfium.getValue(scratch, 'i32')) === 'PsFill') return true
  }
  return false
}

/**
 * Where a picture lies on the page, as the box it fills when level (displayed points from the top-left) and how far it is turned
 * (clockwise degrees). A shape that Fill & Sign drew has no turn. `matrix` is 32 bytes of working space.
 */
function frameOf(
  pdfium: WrappedPdfiumModule,
  object: number,
  mapper: ReturnType<typeof createPageMapper>,
  bounds: number,
  matrix: number
): { x: number; y: number; width: number; height: number; angle: number } | null {
  const getValue = pdfium.pdfium.getValue
  if (pdfium.FPDFPageObj_GetType(object) === PAGE_OBJECT_IMAGE && pdfium.FPDFPageObj_GetMatrix(object, matrix)) {
    const [a, b, c, d, e, f] = [0, 4, 8, 12, 16, 20].map((offset) => getValue(matrix + offset, 'float'))
    const angle = (-Math.atan2(b, a) * 180) / Math.PI
    if (Math.abs(angle) > 0.05 && Math.abs(a * c + b * d) < 1e-3 * Math.hypot(a, b) * Math.hypot(c, d)) {
      const width = Math.hypot(a, b)
      const height = Math.hypot(c, d)
      const [cx, cy] = mapper.point(e + (a + c) / 2, f + (b + d) / 2)
      return { x: cx - width / 2, y: cy - height / 2, width, height, angle }
    }
  }
  if (!pdfium.FPDFPageObj_GetBounds(object, bounds, bounds + 4, bounds + 8, bounds + 12)) return null
  const rect = mapper.rect(getValue(bounds, 'float'), getValue(bounds + 12, 'float'), getValue(bounds + 8, 'float'), getValue(bounds + 4, 'float'))
  return { ...rect, angle: 0 }
}

async function getPageImages(docId: number, pageIndex: number): Promise<PageImage[]> {
  const pdfium = await getPdfium()
  const document = getDocument(docId)
  const size = document.pages[pageIndex]
  const page = pdfium.FPDF_LoadPage(document.handle, pageIndex)
  if (!page || !size) throw new PdfError('render', 'Couldn’t load this page. Try again, or reopen the document.')
  const { malloc, free } = pdfium.pdfium.wasmExports
  const bounds = malloc(16)
  const mapper = createPageMapper(pdfium, page, size)
  const rects: PageImage[] = []
  const scratch = malloc(80)
  const matrix = malloc(32)
  try {
    for (let index = 0; index < pdfium.FPDFPage_CountObjects(page); index++) {
      const object = pdfium.FPDFPage_GetObject(page, index)
      const type = pdfium.FPDFPageObj_GetType(object)
      // Pictures, and the shapes Fill & Sign drew (found by their mark).
      const tagged = (type === PAGE_OBJECT_IMAGE || type === PAGE_OBJECT_PATH) && isFillObject(pdfium, object, scratch)
      if (type !== PAGE_OBJECT_IMAGE && !(type === PAGE_OBJECT_PATH && tagged)) continue
      const rect = frameOf(pdfium, object, mapper, bounds, matrix)
      if (!rect) continue
      // A line is thin: what Fill & Sign drew is kept however small.
      if (tagged || (rect.width >= MIN_PICTURE && rect.height >= MIN_PICTURE)) rects.push({ ...rect, tagged, shape: type === PAGE_OBJECT_PATH })
    }
  } finally {
    mapper.free()
    free(bounds)
    free(scratch)
    free(matrix)
    pdfium.FPDF_ClosePage(page)
  }
  return rects
}

/**
 * Moves, resizes or deletes pictures. A picture is found by its box (the nearest picture whose box matches the one the editor
 * saw); moving or resizing maps that box onto the new one, which for a picture is a scale and a shift.
 */
async function editImages(source: PdfSource, edits: ImageEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }> {
  const temp = await openTemp(source)
  try {
    const result = await editImagesIn(temp, edits)
    return { data: await temp.native.saveAsCopy(temp.doc).toPromise(), ...result }
  } finally {
    await temp.close()
  }
}

/** Moves, resizes, turns or deletes pictures of the open document itself: nothing is saved or reopened. */
async function editImagesLive(docId: number, edits: ImageEdit[]): Promise<{ edited: number; notes: string[] }> {
  const { native } = await loadModule()
  const loaded = getDocument(docId)
  return editImagesIn({ native, doc: loaded.doc, id: loaded.doc.id }, edits)
}

/** The picture edit itself, made on a document in memory (the caller decides whether to save it). */
async function editImagesIn(temp: EditTarget, edits: ImageEdit[]): Promise<{ edited: number; notes: string[] }> {
  const pdfium = await getPdfium()
  const notes: string[] = []
  let edited = 0
  {
    const { native, doc } = temp
    const context = (native as unknown as NativeInternals).cache.getContext(temp.id)
    if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
    const { malloc, free } = pdfium.pdfium.wasmExports
    const getValue = pdfium.pdfium.getValue
    const buffer = malloc(48)
    const scratch = malloc(80)
    const matrix = malloc(32)

    const byPage = new Map<number, ImageEdit[]>()
    for (const edit of edits) byPage.set(edit.page, [...(byPage.get(edit.page) ?? []), edit])

    for (const [pageIndex, pageEdits] of byPage) {
      const page = doc.pages[pageIndex]
      if (!page) continue
      if (page.rotation !== 0) {
        notes.push(`Page ${pageIndex + 1} is rotated, so its pictures can’t be edited yet.`)
        continue
      }
      const pageContext = context.acquirePage(pageIndex)
      try {
        const pagePtr = pageContext.pagePtr
        const sizeX = Math.round(page.size.width * DEVICE_UNITS)
        const sizeY = Math.round(page.size.height * DEVICE_UNITS)
        const toPage = (x: number, y: number): [number, number] => {
          pdfium.FPDF_DeviceToPage(pagePtr, 0, 0, sizeX, sizeY, 0, Math.round(x * DEVICE_UNITS), Math.round(y * DEVICE_UNITS), buffer, buffer + 8)
          return [getValue(buffer, 'double'), getValue(buffer + 8, 'double')]
        }
        // A displayed box as page-space edges.
        const toBox = (rect: PageRect): { left: number; right: number; bottom: number; top: number } => {
          const [x1, y1] = toPage(rect.x, rect.y)
          const [x2, y2] = toPage(rect.x + rect.width, rect.y + rect.height)
          return { left: Math.min(x1, x2), right: Math.max(x1, x2), bottom: Math.min(y1, y2), top: Math.max(y1, y2) }
        }

        const mapper = createPageMapper(pdfium, pagePtr, page.size)
        for (const edit of pageEdits) {
          let best = 0
          let bestError = Infinity
          let bestFrame: { x: number; y: number; width: number; height: number; angle: number } | null = null
          for (let index = 0; index < pdfium.FPDFPage_CountObjects(pagePtr); index++) {
            const object = pdfium.FPDFPage_GetObject(pagePtr, index)
            const kind = pdfium.FPDFPageObj_GetType(object)
            if (kind !== PAGE_OBJECT_IMAGE && !(kind === PAGE_OBJECT_PATH && isFillObject(pdfium, object, scratch))) continue
            const frame = frameOf(pdfium, object, mapper, buffer + 16, matrix)
            if (!frame) continue
            const error = Math.abs(frame.x - edit.from.x) + Math.abs(frame.y - edit.from.y) + Math.abs(frame.width - edit.from.width) + Math.abs(frame.height - edit.from.height)
            if (error < bestError) {
              bestError = error
              best = object
              bestFrame = frame
            }
          }
          if (!best || bestError > 6) {
            notes.push(`Page ${pageIndex + 1}: couldn’t find the picture. It may have moved or been edited already.`)
            continue
          }
          if (edit.to === null) {
            if (pdfium.FPDFPage_RemoveObject(pagePtr, best)) pdfium.FPDFPageObj_Destroy(best)
          } else if (pdfium.FPDFPageObj_GetType(best) === PAGE_OBJECT_IMAGE && ((edit.to.angle ?? bestFrame?.angle ?? 0) !== 0 || (bestFrame?.angle ?? 0) !== 0)) {
            // A turned picture: its matrix is set outright from the box it fills when level, its turn and its middle.
            const angle = ((edit.to.angle ?? bestFrame?.angle ?? 0) * Math.PI) / 180
            const [centreX, centreY] = toPage(edit.to.x + edit.to.width / 2, edit.to.y + edit.to.height / 2)
            const a = edit.to.width * Math.cos(angle)
            const b = -edit.to.width * Math.sin(angle)
            const c = edit.to.height * Math.sin(angle)
            const d = edit.to.height * Math.cos(angle)
            new Float32Array(heap(pdfium).buffer, matrix, 6).set([a, b, c, d, centreX - (a + c) / 2, centreY - (b + d) / 2])
            pdfium.FPDFPageObj_SetMatrix(best, matrix)
          } else {
            pdfium.FPDFPageObj_GetBounds(best, buffer + 16, buffer + 20, buffer + 24, buffer + 28)
            const [left, bottom, right, top] = [16, 20, 24, 28].map((offset) => getValue(buffer + offset, 'float'))
            const next = toBox(edit.to)
            const sx = (next.right - next.left) / Math.max(1e-6, right - left)
            const sy = (next.top - next.bottom) / Math.max(1e-6, top - bottom)
            pdfium.FPDFPageObj_Transform(best, sx, 0, 0, sy, next.left - sx * left, next.bottom - sy * bottom)
          }
          edited++
        }
        mapper.free()
        pdfium.FPDFPage_GenerateContent(pagePtr)
      } finally {
        pageContext.release()
      }
    }
    free(buffer)
    free(scratch)
    free(matrix)
    if (edited === 0) throw new PdfError('nothing-to-do', notes[0] ?? 'No changes were made. Check your selection and try again.')
    return { edited, notes }
  }
}

// --- Page objects (shapes, lines, pictures: for the editor) -------------------------

const PAGE_OBJECT_SHADING = 4
const PAGE_OBJECT_FORM = 5
const MAX_OBJECTS = 20000
const MAX_OUTLINE_POINTS = 1500
const CURVE_STEPS = 6

/** Whether a group (form XObject) holds nothing but text, such as a watermark: the editor treats that as text, not as an object. */
function formHoldsOnlyText(pdfium: WrappedPdfiumModule, form: number, depth = 0): boolean {
  const count = pdfium.FPDFFormObj_CountObjects(form)
  if (count <= 0) return false
  for (let i = 0; i < count; i++) {
    const inner = pdfium.FPDFFormObj_GetObject(form, i)
    const type = pdfium.FPDFPageObj_GetType(inner)
    if (type === PAGE_OBJECT_TEXT) continue
    if (type === PAGE_OBJECT_FORM && depth < 4 && formHoldsOnlyText(pdfium, inner, depth + 1)) continue
    return false
  }
  return true
}

/**
 * A path's outline as polylines in displayed points (curves flattened), or undefined when it has too many points to be worth
 * keeping. `matrix` is 32 bytes of working space; `point` is 16 bytes.
 */
function pathOutline(
  pdfium: WrappedPdfiumModule,
  object: number,
  mapper: ReturnType<typeof createPageMapper>,
  matrix: number,
  point: number
): PageObject['outline'] {
  const getValue = pdfium.pdfium.getValue
  const count = pdfium.FPDFPath_CountSegments(object)
  if (count <= 0 || count > MAX_OUTLINE_POINTS) return undefined
  let m = [1, 0, 0, 1, 0, 0]
  if (pdfium.FPDFPageObj_GetMatrix(object, matrix)) m = [0, 4, 8, 12, 16, 20].map((offset) => getValue(matrix + offset, 'float'))
  const read = (segment: number): [number, number] | null => {
    if (!pdfium.FPDFPathSegment_GetPoint(segment, point, point + 4)) return null
    const x = getValue(point, 'float')
    const y = getValue(point + 4, 'float')
    return mapper.point(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])
  }
  const result: NonNullable<PageObject['outline']> = []
  let line: number[] | null = null
  const flush = (closed: boolean): void => {
    if (line && line.length >= 4) result.push({ points: line, closed })
    line = null
  }
  for (let i = 0; i < count; i++) {
    const segment = pdfium.FPDFPath_GetPathSegment(object, i)
    const type = pdfium.FPDFPathSegment_GetType(segment)
    const first = read(segment)
    if (!first) continue
    let closes = pdfium.FPDFPathSegment_GetClose(segment)
    if (type === 2) {
      flush(false)
      line = [first[0], first[1]]
    } else if (type === 1 && i + 2 < count) {
      // A curve takes three segments: two control points and the end.
      const control2 = read(pdfium.FPDFPath_GetPathSegment(object, i + 1))
      const endSegment = pdfium.FPDFPath_GetPathSegment(object, i + 2)
      const end = read(endSegment)
      closes = pdfium.FPDFPathSegment_GetClose(endSegment)
      i += 2
      if (!control2 || !end) continue
      const current: number[] = line ?? [first[0], first[1]]
      line = current
      const sx = current[current.length - 2]
      const sy = current[current.length - 1]
      for (let step = 1; step <= CURVE_STEPS; step++) {
        const t = step / CURVE_STEPS
        const u = 1 - t
        current.push(
          u * u * u * sx + 3 * u * u * t * first[0] + 3 * u * t * t * control2[0] + t * t * t * end[0],
          u * u * u * sy + 3 * u * u * t * first[1] + 3 * u * t * t * control2[1] + t * t * t * end[1]
        )
      }
    } else {
      if (!line) line = [first[0], first[1]]
      else line.push(first[0], first[1])
    }
    if (closes) flush(true)
  }
  flush(false)
  return result.length > 0 ? result : undefined
}

/** Everything on a page that is not text, in drawing order (the index is the object's place in the page's list). */
async function getPageObjects(docId: number, pageIndex: number): Promise<PageObject[]> {
  const pdfium = await getPdfium()
  const document = getDocument(docId)
  const size = document.pages[pageIndex]
  const page = pdfium.FPDF_LoadPage(document.handle, pageIndex)
  if (!page || !size) throw new PdfError('render', 'Couldn’t load this page. Try again, or reopen the document.')
  const { malloc, free } = pdfium.pdfium.wasmExports
  const getValue = pdfium.pdfium.getValue
  const bounds = malloc(16)
  const colors = malloc(16)
  const scratch = malloc(80)
  const matrix = malloc(32)
  const point = malloc(16)
  const mapper = createPageMapper(pdfium, page, size)
  const objects: PageObject[] = []
  try {
    const total = Math.min(pdfium.FPDFPage_CountObjects(page), MAX_OBJECTS)
    for (let index = 0; index < total; index++) {
      const object = pdfium.FPDFPage_GetObject(page, index)
      const type = pdfium.FPDFPageObj_GetType(object)
      let kind: PageObject['kind']
      if (type === PAGE_OBJECT_PATH) kind = 'path'
      else if (type === PAGE_OBJECT_IMAGE) kind = 'image'
      else if (type === PAGE_OBJECT_SHADING) kind = 'shading'
      else if (type === PAGE_OBJECT_FORM) kind = 'form'
      else continue
      if (kind === 'form' && formHoldsOnlyText(pdfium, object)) continue

      let filled = kind !== 'path'
      let stroked = false
      let fill: number | null = null
      let stroke: number | null = null
      let strokeWidth = 0
      let outline: PageObject['outline']
      if (kind === 'path') {
        pdfium.FPDFPath_GetDrawMode(object, scratch, scratch + 4)
        filled = getValue(scratch, 'i32') !== 0
        stroked = getValue(scratch + 4, 'i32') !== 0
        // Something that is neither painted nor stroked is a clipping path, not something to pick up.
        if (!filled && !stroked) continue
        if (filled && pdfium.FPDFPageObj_GetFillColor(object, colors, colors + 4, colors + 8, colors + 12)) {
          fill = ((getValue(colors, 'i32') & 255) << 16) | ((getValue(colors + 4, 'i32') & 255) << 8) | (getValue(colors + 8, 'i32') & 255)
        }
        if (stroked && pdfium.FPDFPageObj_GetStrokeColor(object, colors, colors + 4, colors + 8, colors + 12)) {
          stroke = ((getValue(colors, 'i32') & 255) << 16) | ((getValue(colors + 4, 'i32') & 255) << 8) | (getValue(colors + 8, 'i32') & 255)
        }
        if (stroked && pdfium.FPDFPageObj_GetStrokeWidth(object, scratch + 8) && pdfium.FPDFPageObj_GetMatrix(object, matrix)) {
          const [a, b, c, d] = [0, 4, 8, 12].map((offset) => getValue(matrix + offset, 'float'))
          strokeWidth = getValue(scratch + 8, 'float') * Math.sqrt(Math.abs(a * d - b * c))
        }
        outline = pathOutline(pdfium, object, mapper, matrix, point)
      }
      const frame = frameOf(pdfium, object, mapper, bounds, matrix)
      if (!frame || (frame.width < 0.01 && frame.height < 0.01)) continue
      objects.push({
        index,
        kind,
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
        angle: frame.angle,
        filled,
        stroked,
        fill,
        stroke,
        strokeWidth,
        outline,
        tagged: (kind === 'image' || kind === 'path') && isFillObject(pdfium, object, scratch)
      })
    }
  } finally {
    mapper.free()
    free(bounds)
    free(colors)
    free(scratch)
    free(matrix)
    free(point)
    pdfium.FPDF_ClosePage(page)
  }
  return objects
}

/**
 * Moves, reshapes, deletes or restacks page objects. An object is found by its place in the page's list and checked against the
 * box the editor saw. Changes to shape come first (they do not move anything in the list), then restacking, then deletions.
 */
async function editObjects(source: PdfSource, edits: ObjectEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }> {
  const pdfium = await getPdfium()
  const temp = await openTemp(source)
  const notes: string[] = []
  let edited = 0
  try {
    const { native, doc } = temp
    const context = (native as unknown as NativeInternals).cache.getContext(temp.id)
    if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
    const { malloc, free } = pdfium.pdfium.wasmExports
    const getValue = pdfium.pdfium.getValue
    const buffer = malloc(64)
    const matrix = malloc(32)

    const byPage = new Map<number, ObjectEdit[]>()
    for (const edit of edits) byPage.set(edit.page, [...(byPage.get(edit.page) ?? []), edit])

    for (const [pageIndex, pageEdits] of byPage) {
      const page = doc.pages[pageIndex]
      if (!page) continue
      if (page.rotation !== 0) {
        notes.push(`Page ${pageIndex + 1} is rotated, so its shapes and lines can’t be edited yet.`)
        continue
      }
      const pageContext = context.acquirePage(pageIndex)
      try {
        const pagePtr = pageContext.pagePtr
        const sizeX = Math.round(page.size.width * DEVICE_UNITS)
        const sizeY = Math.round(page.size.height * DEVICE_UNITS)
        const toPage = (x: number, y: number): [number, number] => {
          pdfium.FPDF_DeviceToPage(pagePtr, 0, 0, sizeX, sizeY, 0, Math.round(x * DEVICE_UNITS), Math.round(y * DEVICE_UNITS), buffer, buffer + 8)
          return [getValue(buffer, 'double'), getValue(buffer + 8, 'double')]
        }
        /** The page-space matrix that does what a displayed-space matrix does (found from how it moves three points). */
        const inPage = (m: [number, number, number, number, number, number]): [number, number, number, number, number, number] | null => {
          const far = 1000
          const shown: [number, number][] = [[0, 0], [far, 0], [0, far]]
          const before = shown.map(([x, y]) => toPage(x, y))
          const after = shown.map(([x, y]) => toPage(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]))
          const ux = before[1][0] - before[0][0]
          const uy = before[1][1] - before[0][1]
          const vx = before[2][0] - before[0][0]
          const vy = before[2][1] - before[0][1]
          const det = ux * vy - vx * uy
          if (Math.abs(det) < 1e-9) return null
          const px = after[1][0] - after[0][0]
          const py = after[1][1] - after[0][1]
          const qx = after[2][0] - after[0][0]
          const qy = after[2][1] - after[0][1]
          // L = [p q] · [u v]⁻¹
          const a = (px * vy - qx * uy) / det
          const c = (qx * ux - px * vx) / det
          const b = (py * vy - qy * uy) / det
          const d = (qy * ux - py * vx) / det
          const e = after[0][0] - (a * before[0][0] + c * before[0][1])
          const f = after[0][1] - (b * before[0][0] + d * before[0][1])
          return [a, b, c, d, e, f]
        }

        const mapper = createPageMapper(pdfium, pagePtr, page.size)
        const count = pdfium.FPDFPage_CountObjects(pagePtr)
        // Find every object first, so deleting or restacking one does not change which one another edit means.
        const found: { edit: ObjectEdit; object: number }[] = []
        for (const edit of pageEdits) {
          if (edit.index < 0 || edit.index >= count) {
            notes.push(`Page ${pageIndex + 1}: couldn’t find the shape or line. It may have moved or been edited already.`)
            continue
          }
          const object = pdfium.FPDFPage_GetObject(pagePtr, edit.index)
          const frame = frameOf(pdfium, object, mapper, buffer + 16, matrix)
          const error = frame ? Math.abs(frame.x - edit.frame.x) + Math.abs(frame.y - edit.frame.y) + Math.abs(frame.width - edit.frame.width) + Math.abs(frame.height - edit.frame.height) : Infinity
          if (error > 6) {
            notes.push(`Page ${pageIndex + 1}: couldn’t find the shape or line where it was expected. It may have moved or been edited already.`)
            continue
          }
          found.push({ edit, object })
        }

        for (const { edit, object } of found) {
          if (edit.op.kind !== 'transform') continue
          const m = inPage(edit.op.matrix)
          if (!m) continue
          pdfium.FPDFPageObj_Transform(object, m[0], m[1], m[2], m[3], m[4], m[5])
          // A clip that came with the object moves with it.
          const clip = pdfium.FPDFPageObj_GetClipPath(object)
          if (clip && pdfium.FPDFClipPath_CountPaths(clip) > 0) pdfium.FPDFPageObj_TransformClipPath(object, m[0], m[1], m[2], m[3], m[4], m[5])
          edited++
        }

        // Restacking: front and forward go in the order the objects already have, back and backward in the reverse.
        const indexOf = (object: number): number => {
          for (let i = 0; i < pdfium.FPDFPage_CountObjects(pagePtr); i++) if (pdfium.FPDFPage_GetObject(pagePtr, i) === object) return i
          return -1
        }
        const orders = found.filter((entry) => entry.edit.op.kind === 'order').sort((a, b) => a.edit.index - b.edit.index)
        const reverse = orders.length > 0 && ['back', 'backward'].includes((orders[0].edit.op as { how: string }).how)
        for (const { edit, object } of reverse ? orders.reverse() : orders) {
          if (edit.op.kind !== 'order') continue
          const at = indexOf(object)
          if (at < 0 || !pdfium.FPDFPage_RemoveObject(pagePtr, object)) continue
          const rest = pdfium.FPDFPage_CountObjects(pagePtr)
          const target = edit.op.how === 'front' ? rest : edit.op.how === 'back' ? 0 : edit.op.how === 'forward' ? Math.min(at + 1, rest) : Math.max(at - 1, 0)
          if (!pdfium.FPDFPage_InsertObjectAtIndex(pagePtr, object, target)) pdfium.FPDFPage_InsertObject(pagePtr, object)
          edited++
        }

        for (const { object } of found.filter((entry) => entry.edit.op.kind === 'delete')) {
          if (pdfium.FPDFPage_RemoveObject(pagePtr, object)) pdfium.FPDFPageObj_Destroy(object)
          edited++
        }
        mapper.free()
        pdfium.FPDFPage_GenerateContent(pagePtr)
      } finally {
        pageContext.release()
      }
    }
    free(buffer)
    free(matrix)
    if (edited === 0) throw new PdfError('nothing-to-do', notes[0] ?? 'No changes were made. Check your selection and try again.')
    return { data: await native.saveAsCopy(doc).toPromise(), edited, notes }
  } finally {
    await temp.close()
  }
}

// --- Text blocks (for the text editor) ---------------------------------------

/** A run of characters on one line that share a font, size and colour. */
interface Fragment {
  text: string
  x: number
  y: number
  width: number
  height: number
  baseline: number
  size: number
  bold: boolean
  italic: boolean
  color: number
  fontName: string
  family: string
  /**
   * Degrees clockwise the text is turned. A turned fragment's x, y, width, height and baseline are measured in the frame
   * where its text is level (the page turned back about its origin), not on the page.
   */
  angle: number
  /** For turned text: where the last letter starts (in that frame) and how many characters there are, to work out the width. */
  lastX: number
  chars: number
  /** Whether a space came before it (a change of style at a space has to keep that space). */
  spaceBefore: boolean
  /** Where each letter of the text starts (a space takes the start of the letter after it). */
  xs: number[]
}

const sameStyle = (a: Fragment, b: Fragment): boolean =>
  a.bold === b.bold && a.italic === b.italic && a.color === b.color && a.family === b.family && Math.abs(a.size - b.size) < 0.6 && Math.abs(a.angle - b.angle) < 1

const TURNED = 0.75
const turn = (x: number, y: number, degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180
  return [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)]
}

/**
 * The size a character is drawn at, in points. PDFium's font size is the one in the text operator; a page whose content is drawn
 * under a scale (a browser's "Print to PDF" draws everything at 0.75 of the sizes in its style sheet) shows the letters at that
 * size times the text matrix's scale, which is what Acrobat reports and what an edit has to reproduce. `scratch` is 24 bytes of
 * working space.
 */
function visibleFontSize(pdfium: WrappedPdfiumModule, textPage: number, index: number, scratch: number): number {
  const size = pdfium.FPDFText_GetFontSize(textPage, index)
  if (!size || !pdfium.FPDFText_GetMatrix(textPage, index, scratch)) return size
  const getValue = pdfium.pdfium.getValue
  const scale = Math.hypot(getValue(scratch + 8, 'float'), getValue(scratch + 12, 'float'))
  // A text matrix with no scale (zero, or not a number) leaves the size as it is. Pages drawn at a small fraction of their font
  // sizes are real: one PDF writer sets 327.68 and scales by 0.03.
  return Number.isFinite(scale) && scale > 1e-4 ? size * scale : size
}

/** What an embedded font program says it is. */
interface FontIdentity {
  postscript: string
  family: string
  bold: boolean
  italic: boolean
}

/** Reads the names and style of a TrueType or OpenType font program (its name, OS/2 and head tables), or null if it has none. */
function readFontIdentity(bytes: Uint8Array): FontIdentity | null {
  if (bytes.length < 12) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = view.getUint32(0)
  if (tag !== 0x00010000 && tag !== 0x74727565 && tag !== 0x4f54544f) return null
  const count = view.getUint16(4)
  const tables = new Map<string, { offset: number; length: number }>()
  for (let i = 0; i < count && 12 + i * 16 + 16 <= bytes.length; i++) {
    const at = 12 + i * 16
    const name = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3])
    tables.set(name, { offset: view.getUint32(at + 8), length: view.getUint32(at + 12) })
  }
  const table = tables.get('name')
  if (!table || table.offset + table.length > bytes.length) return null
  const records = view.getUint16(table.offset + 2)
  const strings = table.offset + view.getUint16(table.offset + 4)
  const found = new Map<number, string>()
  for (let i = 0; i < records; i++) {
    const at = table.offset + 6 + i * 12
    if (at + 12 > bytes.length) break
    const platform = view.getUint16(at)
    const id = view.getUint16(at + 6)
    const length = view.getUint16(at + 8)
    const start = strings + view.getUint16(at + 10)
    if ((id !== 1 && id !== 2 && id !== 6) || start + length > bytes.length) continue
    let text = ''
    if (platform === 3 || platform === 0) for (let k = 0; k + 1 < length; k += 2) text += String.fromCharCode(view.getUint16(start + k))
    else for (let k = 0; k < length; k++) text += String.fromCharCode(bytes[start + k])
    // Windows names win over the older Macintosh ones.
    if (platform === 3 || !found.has(id)) found.set(id, text.trim())
  }
  const family = found.get(1) ?? ''
  const postscript = found.get(6) ?? ''
  if (family === '' && postscript === '') return null
  const style = (found.get(2) ?? '').toLowerCase()
  let bold = /bold/.test(style)
  let italic = /italic|oblique/.test(style)
  const os2 = tables.get('OS/2')
  if (os2 && os2.length >= 64 && os2.offset + 64 <= bytes.length) {
    bold ||= view.getUint16(os2.offset + 4) >= 600 || (view.getUint16(os2.offset + 62) & 32) !== 0
    italic ||= (view.getUint16(os2.offset + 62) & 1) !== 0
  }
  const head = tables.get('head')
  if (head && head.length >= 46 && head.offset + 46 <= bytes.length) {
    bold ||= (view.getUint16(head.offset + 44) & 1) !== 0
    italic ||= (view.getUint16(head.offset + 44) & 2) !== 0
  }
  return { postscript, family, bold, italic }
}

/**
 * What the font of a character really is, read from the font program embedded in the file. A name in the file's font dictionary can
 * be anything ("CIDFont+F1" is what some writers make of every font), and the weight PDFium works out from the descriptor is wrong
 * for them, but the font program carries its own names and style. Null for a font that is not embedded or has no readable names.
 * `cache` holds the answers for the call, by font.
 */
function embeddedIdentity(pdfium: WrappedPdfiumModule, textPage: number, index: number, cache: Map<number, FontIdentity | null>): FontIdentity | null {
  const object = pdfium.FPDFText_GetTextObject(textPage, index)
  const font = object ? pdfium.FPDFTextObj_GetFont(object) : 0
  if (!font) return null
  if (cache.has(font)) return cache.get(font) ?? null
  let identity: FontIdentity | null = null
  if (pdfium.FPDFFont_GetIsEmbedded(font)) {
    const { malloc, free } = pdfium.pdfium.wasmExports
    const lengthAt = malloc(4)
    try {
      if (pdfium.FPDFFont_GetFontData(font, 0, 0, lengthAt)) {
        const length = pdfium.pdfium.getValue(lengthAt, 'i32')
        if (length > 12 && length < 64_000_000) {
          const buffer = malloc(length)
          try {
            if (pdfium.FPDFFont_GetFontData(font, buffer, length, lengthAt)) identity = readFontIdentity(heap(pdfium).slice(buffer, buffer + length))
          } finally {
            free(buffer)
          }
        }
      }
    } finally {
      free(lengthAt)
    }
  }
  cache.set(font, identity)
  return identity
}

/**
 * How a character is drawn: its font's name (the font program's own when it is embedded, else the name in the file), bold and
 * italic (from the font program when there is one, which is surer than PDFium's weight and flags), and fill colour as 0xRRGGBB.
 * `buffers` is working space: 256 bytes for the name, 4 for the flags, 16 for the colour.
 */
function charStyle(
  pdfium: WrappedPdfiumModule,
  textPage: number,
  index: number,
  identities: Map<number, FontIdentity | null>,
  buffers: { name: number; flags: number; colors: number }
): { fontName: string; bold: boolean; italic: boolean; color: number } {
  const getValue = pdfium.pdfium.getValue
  const weight = pdfium.FPDFText_GetFontWeight(textPage, index)
  heap(pdfium).fill(0, buffers.name, buffers.name + 256)
  pdfium.FPDFText_GetFontInfo(textPage, index, buffers.name, 255, buffers.flags)
  const nameInFile = pdfium.pdfium.UTF8ToString(buffers.name)
  const identity = embeddedIdentity(pdfium, textPage, index, identities)
  const fontName = identity && identity.postscript !== '' ? identity.postscript : nameInFile
  const italic = identity ? identity.italic : (getValue(buffers.flags, 'i32') & FONT_ITALIC_FLAG) !== 0 || /italic|oblique/i.test(fontName)
  const bold = identity ? identity.bold || /black|heavy/i.test(fontName) : weight >= 600 || /bold|black|heavy|semibold/i.test(fontName)
  const { colors } = buffers
  let color = 0
  if (pdfium.FPDFText_GetFillColor(textPage, index, colors, colors + 4, colors + 8, colors + 12)) {
    color = ((getValue(colors, 'i32') & 255) << 16) | ((getValue(colors + 4, 'i32') & 255) << 8) | (getValue(colors + 8, 'i32') & 255)
  }
  return { fontName, bold, italic, color }
}

/** The header, footer, watermark or Bates number mark a page object carries, if it has one. `scratch` is 1040 bytes of working space. */
function readArtifact(pdfium: WrappedPdfiumModule, object: number, scratch: number): ArtifactInfo | null {
  const getValue = pdfium.pdfium.getValue
  const text = (mark: number, key: string): string | null => {
    if (!pdfium.FPDFPageObjMark_GetParamStringValue(mark, key, scratch + 8, 1000, scratch)) return null
    const bytes = getValue(scratch, 'i32')
    return bytes > 2 && bytes <= 1000 ? readUtf16(pdfium, scratch + 8, bytes) : null
  }
  for (let index = 0; index < pdfium.FPDFPageObj_CountMarks(object); index++) {
    const mark = pdfium.FPDFPageObj_GetMark(object, index)
    if (!mark || !pdfium.FPDFPageObjMark_GetName(mark, scratch + 8, 64, scratch)) continue
    if (readUtf16(pdfium, scratch + 8, getValue(scratch, 'i32')) !== 'Artifact') continue
    const id = text(mark, 'PsBox')
    const kind = text(mark, 'PsKind')
    if (!id || !kind || !['header', 'footer', 'watermark', 'bates'].includes(kind)) continue
    return { id, kind: kind as ArtifactInfo['kind'], template: text(mark, 'PsTemplate') ?? '', position: (text(mark, 'PsPos') ?? 'top-left') as ArtifactInfo['position'] }
  }
  return null
}

/** The pages that carry the header, footer, watermark or Bates number with this id. */
async function findArtifactPages(docId: number, artifactId: string): Promise<number[]> {
  const pdfium = await getPdfium()
  const document = getDocument(docId)
  const scratch = pdfium.pdfium.wasmExports.malloc(1040)
  const pages: number[] = []
  try {
    for (let index = 0; index < document.pages.length; index++) {
      const page = pdfium.FPDF_LoadPage(document.handle, index)
      if (!page) continue
      try {
        for (let o = 0; o < pdfium.FPDFPage_CountObjects(page); o++) {
          const object = pdfium.FPDFPage_GetObject(page, o)
          if (pdfium.FPDFPageObj_GetType(object) !== PAGE_OBJECT_TEXT) continue
          if (readArtifact(pdfium, object, scratch)?.id === artifactId) {
            pages.push(index)
            break
          }
        }
      } finally {
        pdfium.FPDF_ClosePage(page)
      }
      if (index % 20 === 19) await nextTurn()
    }
  } finally {
    pdfium.pdfium.wasmExports.free(scratch)
  }
  return pages
}

/**
 * The page's text as blocks. Characters become fragments (one line, one style); fragments that follow each other
 * downwards at an even line distance, in the same style and lined up on the left, centre or right, become the lines of a block.
 */
async function getTextBlocks(docId: number, pageIndex: number): Promise<TextBlock[]> {
  const pdfium = await getPdfium()
  const document = getDocument(docId)
  const size = document.pages[pageIndex]
  const page = pdfium.FPDF_LoadPage(document.handle, pageIndex)
  if (!page || !size) throw new PdfError('render', 'Couldn’t load this page. Try again, or reopen the document.')
  const textPage = pdfium.FPDFText_LoadPage(page)
  const { malloc, free } = pdfium.pdfium.wasmExports
  const box = malloc(32)
  const origin = malloc(16)
  const nameBuffer = malloc(256)
  const colors = malloc(16)
  const flags = malloc(4)
  const mapper = createPageMapper(pdfium, page, size)
  const getValue = pdfium.pdfium.getValue
  const fragments: Fragment[] = []
  const identities = new Map<number, FontIdentity | null>()
  const scratch = malloc(1040)
  // The header, footer, watermark and Bates number objects of the page: what they are, where their middle is and how they are turned.
  const marked: { info: ArtifactInfo; x: number; y: number; angle: number }[] = []
  try {
    let current: Fragment | null = null
    let spaces = 0
    const close = (): void => {
      if (current && current.text.trim().length > 0) {
        const done: Fragment = current
        // A turned fragment's width is its letters' starts plus one more advance (the average so far).
        if (done.angle !== 0) done.width = done.chars > 1 ? ((done.lastX - done.x) * done.chars) / (done.chars - 1) : done.size * 0.5
        fragments.push(done)
      }
      current = null
      spaces = 0
    }
    const count = textPage ? pdfium.FPDFText_CountChars(textPage) : 0
    for (let index = 0; index < count; index++) {
      const code = pdfium.FPDFText_GetUnicode(textPage, index)
      if (code === 0) continue
      if (code === 10 || code === 13) {
        close()
        continue
      }
      if (code === 32 || code === 9 || code === 160) {
        spaces++
        continue
      }
      const ok = pdfium.FPDFText_GetLooseCharBox(textPage, index, box)
      const rect = ok ? mapper.rect(getValue(box, 'float'), getValue(box + 4, 'float'), getValue(box + 8, 'float'), getValue(box + 12, 'float')) : null
      const char = String.fromCodePoint(code)
      if (!rect || (rect.width <= 0 && rect.height <= 0)) {
        // A generated character (a hyphen added at a line end, say) has no box; it belongs to the text before it.
        if (current) (current as Fragment).text += char
        continue
      }
      const fontSize = visibleFontSize(pdfium, textPage, index, box) || rect.height
      const radians = pdfium.FPDFText_GetCharAngle(textPage, index)
      // PDFium counts the angle clockwise on the screen, as the blocks do.
      let degrees = radians > 0 ? (radians * 180) / Math.PI : 0
      if (degrees > 180) degrees -= 360
      const turned = Math.abs(degrees) > TURNED
      const { fontName, bold, italic, color } = charStyle(pdfium, textPage, index, identities, { name: nameBuffer, flags, colors })
      // The baseline the letter sits on, which the box's bottom edge only approximates.
      let baseline = rect.y + rect.height * 0.8
      let start: [number, number] | null = null
      if (pdfium.FPDFText_GetCharOrigin(textPage, index, origin, origin + 8)) {
        start = mapper.point(getValue(origin, 'double'), getValue(origin + 8, 'double'))
        baseline = start[1]
      }
      if (turned && !start) continue
      // Turned text is measured in the frame where it is level: the letter's start there, and a nominal box around the baseline.
      const level = turned && start ? turn(start[0], start[1], -degrees) : null
      const candidate: Fragment = {
        text: char,
        x: level ? level[0] : rect.x,
        y: level ? level[1] - 0.9 * fontSize : rect.y,
        width: level ? 0 : rect.width,
        height: level ? 1.2 * fontSize : rect.height,
        baseline: level ? level[1] : baseline,
        size: fontSize,
        bold,
        italic,
        color,
        fontName,
        family: familyOf(fontName),
        angle: turned ? degrees : 0,
        lastX: level ? level[0] : 0,
        chars: 1,
        spaceBefore: spaces > 0,
        xs: [level ? level[0] : rect.x]
      }
      const joined: Fragment | null = current
      const gap = joined ? candidate.x - (joined.x + joined.width) : 0
      const along = joined ? candidate.x - joined.lastX : 0
      if (
        joined &&
        sameStyle(joined, candidate) &&
        Math.abs(candidate.baseline - joined.baseline) < 0.25 * fontSize &&
        (turned ? along > 0 && along < (spaces > 0 ? 2.2 : 1.4) * fontSize : gap > -0.5 * fontSize && gap < (spaces > 0 ? 1.6 : 0.6) * fontSize)
      ) {
        if (turned) {
          joined.lastX = candidate.x
          joined.chars += spaces + 1
          joined.text += (spaces > 0 ? ' ' : '') + char
          joined.xs.push(...(spaces > 0 ? [candidate.x] : []), candidate.x)
          spaces = 0
          continue
        }
        joined.text += (spaces > 0 ? ' ' : '') + char
        joined.xs.push(...(spaces > 0 ? [rect.x] : []), rect.x)
        const right = Math.max(joined.x + joined.width, rect.x + rect.width)
        const top = Math.min(joined.y, rect.y)
        const bottom = Math.max(joined.y + joined.height, rect.y + rect.height)
        joined.width = right - joined.x
        joined.y = top
        joined.height = bottom - top
      } else {
        close()
        current = candidate
      }
      spaces = 0
    }
    close()
    for (let index = 0; index < pdfium.FPDFPage_CountObjects(page); index++) {
      const object = pdfium.FPDFPage_GetObject(page, index)
      if (pdfium.FPDFPageObj_GetType(object) !== PAGE_OBJECT_TEXT) continue
      const info = readArtifact(pdfium, object, scratch)
      if (!info || !pdfium.FPDFPageObj_GetBounds(object, origin, origin + 4, origin + 8, origin + 12) || !pdfium.FPDFPageObj_GetMatrix(object, box)) continue
      const [x, y] = mapper.point((getValue(origin, 'float') + getValue(origin + 8, 'float')) / 2, (getValue(origin + 4, 'float') + getValue(origin + 12, 'float')) / 2)
      // The text matrix is turned counter-clockwise on the page; the blocks count clockwise on the screen.
      const angle = -(Math.atan2(getValue(box + 4, 'float'), getValue(box, 'float')) * 180) / Math.PI
      marked.push({ info, x, y, angle: Math.abs(angle) > TURNED ? angle : 0 })
    }
  } finally {
    mapper.free()
    free(box)
    free(origin)
    free(nameBuffer)
    free(colors)
    free(flags)
    free(scratch)
    if (textPage) pdfium.FPDFText_ClosePage(textPage)
    pdfium.FPDF_ClosePage(page)
  }

  // --- Lines: pieces on one baseline join into a line whatever their styles; a bullet or number in front stays apart. ---
  const MARKER_TEXT = /^(?:[•●○◦▪▫■□◆◇▶►‣⁃∙·*–—-]|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)]|\(?[ivxIVX]{1,5}[.)])$/
  const isMarker = (piece: Fragment): boolean => {
    const text = piece.text.trim()
    if (text.length === 0) return false
    if (MARKER_TEXT.test(text)) return true
    // A single symbol from a symbol font (Wingdings and Symbol bullets come out as private-use letters).
    return text.length === 1 && (/[-]/.test(text) || /symbol|wingding|dingbat|zapf/i.test(piece.fontName))
  }
  const styleKey = (piece: Fragment): string => `${piece.bold ? 1 : 0}${piece.italic ? 1 : 0}${piece.color}${piece.family}`

  interface Line {
    pieces: Fragment[]
    marker: Fragment | null
    /** The whole line's extent (the marker included), and where the text itself starts and how wide it is. */
    x: number
    width: number
    y: number
    height: number
    bx: number
    bwidth: number
    baseline: number
    size: number
    angle: number
    family: string
    /** A signature when every piece shares one style; null when they differ. */
    uniform: string | null
  }

  fragments.sort((a, b) => a.baseline - b.baseline || a.x - b.x)
  const rows: Fragment[][] = []
  for (const fragment of fragments) {
    const row = rows[rows.length - 1]
    const reference = row ? row[0] : null
    if (row && reference && Math.abs(fragment.baseline - reference.baseline) <= 0.3 * Math.min(fragment.size, reference.size) && Math.abs(fragment.angle - reference.angle) < 1) row.push(fragment)
    else rows.push([fragment])
  }
  const allLines: Line[] = []
  const makeLine = (pieces: Fragment[]): void => {
    if (pieces.length === 0) return
    let marker = pieces.length > 1 && isMarker(pieces[0]) ? pieces[0] : null
    let body = marker ? pieces.slice(1) : pieces
    // A number or bullet written in the same style as its text comes out as the first word of the text: it is split off here.
    if (!marker) {
      const head = pieces[0]
      const found = head.angle === 0 ? /^(\d{1,3}[.)]|[•●○◦▪‣∙·])\s+(?=\S)/.exec(head.text) : null
      if (found && head.xs.length >= found[0].length) {
        const at = found[0].length
        const bodyX = head.xs[at]
        marker = { ...head, text: found[1], width: Math.max(1, bodyX - head.x), xs: head.xs.slice(0, found[1].length) }
        body = [{ ...head, text: head.text.slice(at), x: bodyX, width: head.x + head.width - bodyX, xs: head.xs.slice(at), spaceBefore: false }, ...pieces.slice(1)]
      }
    }
    const dominant = body.reduce((best, piece) => (piece.text.length > best.text.length ? piece : best), body[0])
    const keys = new Set(body.map(styleKey))
    const right = Math.max(...pieces.map((piece) => piece.x + piece.width))
    const bright = Math.max(...body.map((piece) => piece.x + piece.width))
    allLines.push({
      pieces: body,
      marker,
      x: pieces[0].x,
      width: right - pieces[0].x,
      y: Math.min(...pieces.map((piece) => piece.y)),
      height: Math.max(...pieces.map((piece) => piece.y + piece.height)) - Math.min(...pieces.map((piece) => piece.y)),
      bx: body[0].x,
      bwidth: bright - body[0].x,
      baseline: dominant.baseline,
      size: dominant.size,
      angle: dominant.angle,
      family: dominant.family,
      uniform: keys.size === 1 ? [...keys][0] : null
    })
  }
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x)
    let current: Fragment[] = []
    for (const piece of row) {
      const last = current[current.length - 1]
      const gap = last ? piece.x - (last.x + last.width) : 0
      const size = last ? Math.max(last.size, piece.size) : piece.size
      // A bullet or number may stand well away from its text; anything else joins only when it follows closely.
      const afterMarker = current.length === 1 && isMarker(current[0]) && gap < 4 * size && !isMarker(piece)
      if (last && (afterMarker || (gap > -0.5 * size && gap < 1.2 * size))) {
        current.push(piece)
      } else {
        makeLine(current)
        current = [piece]
      }
    }
    makeLine(current)
  }

  interface Group {
    lines: Line[]
    align: 'left' | 'center' | 'right' | null
    pitch: number
  }
  // Lines of the same size that suit each other: two lines in one style must have the same style; a line of mixed styles suits any.
  const compatible = (a: Line, b: Line): boolean =>
    Math.abs(a.angle - b.angle) < 1 && Math.abs(a.size - b.size) < 0.6 && (a.uniform !== null && b.uniform !== null ? a.uniform === b.uniform : true)
  const groups: Group[] = []
  allLines.sort((a, b) => a.baseline - b.baseline || a.x - b.x)
  for (const line of allLines) {
    let best: Group | null = null
    let bestAlign: 'left' | 'center' | 'right' = 'left'
    let bestGap = Infinity
    // A list item always starts a block of its own.
    for (const group of line.marker ? [] : groups) {
      const last = group.lines[group.lines.length - 1]
      if (!compatible(last, line)) continue
      const dy = line.baseline - last.baseline
      if (dy < 0.85 * line.size || dy > 1.7 * line.size || dy >= bestGap) continue
      if (group.lines.length >= 2 && Math.abs(dy - group.pitch) > 0.25 * group.pitch) continue
      const tolerance = 0.6 * line.size
      const left = group.lines.length >= 2 ? Math.abs(line.bx - group.lines[1].bx) <= tolerance : line.bx - last.bx >= -3 * line.size && line.bx - last.bx <= tolerance
      const centre = Math.abs(line.bx + line.bwidth / 2 - (last.bx + last.bwidth / 2)) <= tolerance
      const right = Math.abs(line.bx + line.bwidth - (last.bx + last.bwidth)) <= tolerance
      const fits = (align: 'left' | 'center' | 'right'): boolean => (align === 'left' ? left : align === 'center' ? centre : right)
      const align = group.align ?? (['left', 'center', 'right'] as const).find(fits)
      if (!align || !fits(align)) continue
      best = group
      bestAlign = align
      bestGap = dy
    }
    if (best) {
      best.lines.push(line)
      best.align = bestAlign
      best.pitch = (line.baseline - best.lines[0].baseline) / (best.lines.length - 1)
    } else {
      groups.push({ lines: [line], align: null, pitch: line.size * 1.2 })
    }
  }

  const sameRunStyle = (a: TextRunInfo, b: TextRunInfo): boolean =>
    a.bold === b.bold && a.italic === b.italic && a.color === b.color && a.fontName === b.fontName && Math.abs(a.size - b.size) < 0.3 && a.underline === b.underline && a.rise === b.rise
  const runOf = (piece: Fragment, text: string): TextRunInfo => ({ text, fontName: piece.fontName, size: piece.size, bold: piece.bold, italic: piece.italic, underline: false, color: piece.color, rise: 0 })

  const blocks: TextBlock[] = groups.map((group) => {
    const first = group.lines[0]
    const align = group.align ?? 'left'
    const left = Math.min(...group.lines.map((line) => line.x))
    const right = Math.max(...group.lines.map((line) => line.x + line.width))
    const top = Math.min(...group.lines.map((line) => line.y))
    const bottom = Math.max(...group.lines.map((line) => line.y + line.height))
    const widest = right - left
    // Wrapped lines run on; short lines in a left-aligned block (and every line of a centred or right-aligned one) are real line breaks.
    const paragraphs: BlockParagraph[] = []
    let open: BlockParagraph | null = null
    group.lines.forEach((line, lineIndex) => {
      const previous = group.lines[lineIndex - 1]
      const hard = lineIndex > 0 && (align !== 'left' || previous.width < 0.8 * widest)
      if (!open || hard) {
        open = { runs: [] }
        paragraphs.push(open)
      }
      const paragraph: BlockParagraph = open
      if (lineIndex === 0 && line.marker) {
        paragraph.list = {
          kind: /\d|^[a-zA-Z(][.)]$|^[ivxIVX]+[.)]$/.test(line.marker.text.trim()) ? 'number' : 'bullet',
          marker: runOf(line.marker, line.marker.text.trim()),
          markerX: line.marker.x,
          bodyX: line.bx
        }
      }
      line.pieces.forEach((piece, index) => {
        const joinsLine = paragraph.runs.length > 0
        const lead = joinsLine && (index === 0 || piece.spaceBefore) ? ' ' : ''
        const last = paragraph.runs[paragraph.runs.length - 1]
        const text = last && last.text.endsWith(' ') ? piece.text : lead + piece.text
        const run = runOf(piece, text)
        if (last && sameRunStyle(last, run)) last.text += run.text
        else paragraph.runs.push(run)
      })
    })
    const text = paragraphs.map((paragraph) => paragraph.runs.map((run) => run.text).join('')).join('\n')
    // The block's own font, size and colour are those of most of its letters.
    const allRuns = paragraphs.flatMap((paragraph) => paragraph.runs)
    const dominant = allRuns.reduce((best, run) => (run.text.length > best.text.length ? run : best), allRuns[0])
    // Turned text: move the level frame so the first line's start sits where it does on the page (see TextBlock.angle).
    let shiftX = 0
    let shiftY = 0
    if (first.angle !== 0) {
      const [px, py] = turn(left, first.baseline, first.angle)
      shiftX = px - left
      shiftY = py - first.baseline
    }
    const lineText = (line: Line): string => line.pieces.map((piece, index) => (index > 0 && piece.spaceBefore ? ' ' : '') + piece.text).join('')
    return {
      x: left + shiftX,
      y: top + shiftY,
      width: widest,
      height: bottom - top,
      lines: group.lines.map((line) => ({ text: lineText(line), x: line.x + shiftX, y: line.y + shiftY, width: line.width, height: line.height, baseline: line.baseline + shiftY })),
      paragraphs,
      text,
      fontName: dominant.fontName,
      size: dominant.size,
      bold: dominant.bold,
      italic: dominant.italic,
      color: dominant.color,
      align,
      pitch: group.lines.length >= 2 ? group.pitch : dominant.size * 1.2,
      angle: first.angle
    }
  })
  // An object this application stamped belongs to the block whose box holds its middle (as turned like it).
  for (const block of blocks) {
    const pivot = { x: block.x, y: block.lines[0].baseline }
    const hit = marked.find((entry) => {
      if (Math.abs(entry.angle - block.angle) > 1.5) return false
      const [ox, oy] = turn(entry.x - pivot.x, entry.y - pivot.y, -block.angle)
      const margin = 0.5 * block.size
      return pivot.x + ox >= block.x - margin && pivot.x + ox <= block.x + block.width + margin && pivot.y + oy >= block.y - margin && pivot.y + oy <= block.y + block.height + margin
    })
    if (hit) {
      block.artifact = hit.info
      // A single line keeps the edge it was placed against, so the text can change length without sliding.
      if (block.lines.length === 1) block.align = hit.info.position.endsWith('left') ? 'left' : hit.info.position.endsWith('right') ? 'right' : 'center'
    }
  }
  blocks.sort((a, b) => a.y - b.y || a.x - b.x)
  return blocks
}

const cancelledIds = new Set<number>()
const nextTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

async function searchDocument(request: SearchRequest): Promise<SearchResult> {
  const pdfium = await getPdfium()
  const document = getDocument(request.docId)
  const matches: SearchMatch[] = []
  if (request.query.length === 0) return { matches, truncated: false }

  const { malloc, free } = pdfium.pdfium.wasmExports
  const queryBytes = (request.query.length + 1) * 2
  const queryPtr = malloc(queryBytes)
  pdfium.pdfium.stringToUTF16(request.query, queryPtr, queryBytes)
  const box = malloc(32)
  const flags = request.matchCase ? FPDF_MATCHCASE : 0
  const getValue = pdfium.pdfium.getValue
  let truncated = false

  try {
    for (let pageIndex = 0; pageIndex < document.pages.length && !truncated; pageIndex++) {
      if (cancelledIds.has(request.id)) break
      const page = pdfium.FPDF_LoadPage(document.handle, pageIndex)
      if (!page) continue
      const textPage = pdfium.FPDFText_LoadPage(page)
      const mapper = createPageMapper(pdfium, page, document.pages[pageIndex])
      try {
        const finder = textPage ? pdfium.FPDFText_FindStart(textPage, queryPtr, flags, 0) : 0
        if (finder) {
          while (pdfium.FPDFText_FindNext(finder)) {
            const start = pdfium.FPDFText_GetSchResultIndex(finder)
            const length = pdfium.FPDFText_GetSchCount(finder)
            const rectCount = pdfium.FPDFText_CountRects(textPage, start, length)
            const rects: PageRect[] = []
            for (let r = 0; r < rectCount; r++) {
              if (pdfium.FPDFText_GetRect(textPage, r, box, box + 8, box + 16, box + 24)) {
                rects.push(
                  mapper.rect(
                    getValue(box, 'double'), // left
                    getValue(box + 8, 'double'), // top
                    getValue(box + 16, 'double'), // right
                    getValue(box + 24, 'double') // bottom
                  )
                )
              }
            }
            if (rects.length > 0) matches.push({ page: pageIndex, rects })
            if (matches.length >= request.limit) {
              truncated = true
              break
            }
          }
          pdfium.FPDFText_FindClose(finder)
        }
      } finally {
        mapper.free()
        if (textPage) pdfium.FPDFText_ClosePage(textPage)
        pdfium.FPDF_ClosePage(page)
      }
      // Let render and cancel messages through between pages.
      await nextTurn()
    }
  } finally {
    free(box)
    free(queryPtr)
  }
  return { matches, truncated }
}

async function closeDocument(docId: number): Promise<void> {
  const document = documents.get(docId)
  if (!document) return
  documents.delete(docId)
  const { native } = await loadModule()
  await native.closeDocument(document.doc).toPromise()
}

// --- Page operations --------------------------------------------------------
//
// These work on temporary documents opened straight through PDFium rather than through
// PdfiumNative: importing pages that have form fields with a parent field crashes PDFium
// when the destination was opened by PdfiumNative.

interface Scratch {
  /** FPDF_DOCUMENT pointer. */
  ptr: number
}

interface RawDocument extends Scratch {
  close(): void
}

/** Opens PDF bytes directly in PDFium. The caller must call `close()`. */
async function openRaw(source: PdfSource): Promise<RawDocument> {
  const pdfium = await getPdfium()
  const { malloc, free } = pdfium.pdfium.wasmExports
  const length = source.data.byteLength
  const buffer = malloc(length)
  if (!buffer) throw new PdfError('too-large', 'Not enough memory to open this file. Close other documents or apps and try again.')
  heap(pdfium).set(new Uint8Array(source.data), buffer)
  const ptr = pdfium.FPDF_LoadMemDocument(buffer, length, source.password)
  if (!ptr) {
    const code = pdfium.FPDF_GetLastError()
    free(buffer)
    if (code === FPDF_ERR_PASSWORD) {
      throw new PdfError(
        source.password ? 'wrong-password' : 'password-required',
        source.password ? 'That password isn’t correct. Try again.' : 'This document is password protected. Enter the password to open it.'
      )
    }
    throw new PdfError('invalid', 'Folio can’t open this file. It isn’t a valid PDF, or it’s damaged. Try another copy.')
  }
  return {
    ptr,
    close: () => {
      pdfium.FPDF_CloseDocument(ptr)
      // PDFium reads from this memory until the document is closed.
      free(buffer)
    }
  }
}

/** Opens PDF bytes as a temporary document, runs `work` on it and always closes it again. */
async function withScratch<T>(source: PdfSource, work: (scratch: Scratch) => T | Promise<T>): Promise<T> {
  const raw = await openRaw(source)
  try {
    return await work(raw)
  } finally {
    raw.close()
  }
}

async function saveScratch(scratch: Scratch): Promise<ArrayBuffer> {
  const { native } = await loadModule()
  return native.saveDocument(scratch.ptr)
}

/** Passes `values` to PDFium as an int array in WebAssembly memory. */
function withInts<T>(pdfium: WrappedPdfiumModule, values: number[], use: (pointer: number) => T): T {
  const { malloc, free } = pdfium.pdfium.wasmExports
  const pointer = malloc(Math.max(4, values.length * 4))
  try {
    new Int32Array(heap(pdfium).buffer, pointer, values.length).set(values)
    return use(pointer)
  } finally {
    free(pointer)
  }
}

function importPages(pdfium: WrappedPdfiumModule, target: number, source: number, pages: number[], at: number): void {
  if (pages.length === 0) return
  const ok = withInts(pdfium, pages, (pointer) =>
    pdfium.FPDF_ImportPagesByIndex(target, source, pointer, pages.length, at)
  )
  if (!ok) throw new PdfError('unknown', 'Couldn’t copy the pages. Try again.')
}

const unique = (pages: number[]): number[] => [...new Set(pages)].sort((a, b) => a - b)

function applyOperation(
  pdfium: WrappedPdfiumModule,
  scratch: Scratch,
  operation: PageOperation,
  sources: Map<PageOperation, Scratch>
): void {
  const count = pdfium.FPDF_GetPageCount(scratch.ptr)
  const inRange = (pages: number[]): number[] => {
    const valid = unique(pages)
    if (valid.some((page) => page < 0 || page >= count)) throw new PdfError('unknown', 'One of the page numbers isn’t in this document. Check the page range and try again.')
    return valid
  }
  switch (operation.type) {
    case 'delete': {
      const pages = inRange(operation.pages)
      if (pages.length >= count) throw new PdfError('unknown', 'A document needs at least one page, so you can’t remove them all. Select fewer pages.')
      // Delete from the end so earlier page numbers stay valid.
      for (const page of [...pages].reverse()) pdfium.FPDFPage_Delete(scratch.ptr, page)
      break
    }
    case 'rotate':
      for (const index of inRange(operation.pages)) {
        const page = pdfium.FPDF_LoadPage(scratch.ptr, index)
        if (!page) throw new PdfError('unknown', 'Couldn’t load one of the pages. Reopen the document and try again.')
        pdfium.FPDFPage_SetRotation(page, (pdfium.FPDFPage_GetRotation(page) + operation.quarterTurns) % 4)
        pdfium.FPDF_ClosePage(page)
      }
      break
    case 'move': {
      const pages = inRange(operation.pages)
      const to = Math.max(0, Math.min(count - pages.length, operation.to))
      const ok = withInts(pdfium, pages, (pointer) => pdfium.FPDF_MovePages(scratch.ptr, pointer, pages.length, to))
      if (!ok) throw new PdfError('unknown', 'Couldn’t move the pages. Try again.')
      break
    }
    case 'insertBlank': {
      const at = Math.max(0, Math.min(count, operation.at))
      for (let i = 0; i < operation.count; i++) {
        const page = pdfium.FPDFPage_New(scratch.ptr, at + i, operation.width, operation.height)
        if (!page) throw new PdfError('unknown', 'Couldn’t add the blank page. Try again.')
        pdfium.FPDF_ClosePage(page)
      }
      break
    }
    case 'insertPages': {
      const source = sources.get(operation)
      if (!source) throw new PdfError('unknown', 'The file you’re inserting pages from is no longer available. Choose it again.')
      const available = pdfium.FPDF_GetPageCount(source.ptr)
      if (operation.pages.some((page) => page < 0 || page >= available)) {
        throw new PdfError('unknown', 'One of the page numbers isn’t in this document. Check the page range and try again.')
      }
      importPages(pdfium, scratch.ptr, source.ptr, operation.pages, Math.max(0, Math.min(count, operation.at)))
      break
    }
  }
}

async function transformDocument(source: PdfSource, operations: PageOperation[]): Promise<ArrayBuffer> {
  const pdfium = await getPdfium()
  return withScratch(source, async (scratch) => {
    // Files whose pages are inserted stay open for the duration of the work.
    const opened = new Map<PageOperation, Scratch>()
    const open: RawDocument[] = []
    try {
      for (const operation of operations) {
        if (operation.type !== 'insertPages') continue
        const raw = await openRaw(operation.source)
        open.push(raw)
        opened.set(operation, raw)
      }
      for (const operation of operations) applyOperation(pdfium, scratch, operation, opened)
      return await saveScratch(scratch)
    } finally {
      for (const raw of open) raw.close()
    }
  })
}

/** A new document for each group, holding that group's pages of the source in order. */
async function extractGroups(source: PdfSource, groups: number[][]): Promise<ArrayBuffer[]> {
  const pdfium = await getPdfium()
  return withScratch(source, async (scratch) => {
    const available = pdfium.FPDF_GetPageCount(scratch.ptr)
    const files: ArrayBuffer[] = []
    for (const group of groups) {
      if (group.length === 0 || group.some((page) => page < 0 || page >= available)) {
        throw new PdfError('unknown', 'One of the page numbers isn’t in this document. Check the page range and try again.')
      }
      const created = pdfium.FPDF_CreateNewDocument()
      if (!created) throw new PdfError('unknown', 'Couldn’t create the new document. Try again.')
      try {
        importPages(pdfium, created, scratch.ptr, group, 0)
        files.push(await saveScratch({ ptr: created }))
      } finally {
        pdfium.FPDF_CloseDocument(created)
      }
    }
    return files
  })
}

/**
 * Joins the files in order. One file is the base the others' pages are added to, so its title
 * and form survive: the first file that has a form, or else the first file. A form only stays
 * fully fillable in the base, because PDFium does not carry other files' field structure across.
 */
async function mergeDocuments(sources: MergeSource[]): Promise<ArrayBuffer> {
  if (sources.length === 0) throw new PdfError('unknown', 'Add at least one file to combine.')
  const pdfium = await getPdfium()
  // Imported form fields still refer to their source document, so every file stays open
  // until the combined file has been saved.
  const open: RawDocument[] = []
  try {
    for (const source of sources) open.push(await openRaw(source))
    const withForm = open.findIndex((raw) => pdfium.FPDF_GetFormType(raw.ptr) !== 0)
    const baseIndex = withForm >= 0 ? withForm : 0
    const base = open[baseIndex]

    const pagesOf = (index: number): number[] => {
      const available = pdfium.FPDF_GetPageCount(open[index].ptr)
      const pages = sources[index].pages ?? Array.from({ length: available }, (_, i) => i)
      if (pages.some((page) => page < 0 || page >= available)) {
        throw new PdfError('unknown', 'One of the page numbers isn’t in this document. Check the page range and try again.')
      }
      return pages
    }

    // The base keeps only the pages that were asked for.
    const keep = new Set(pagesOf(baseIndex))
    const drop: number[] = []
    for (let page = pdfium.FPDF_GetPageCount(base.ptr) - 1; page >= 0; page--) if (!keep.has(page)) drop.push(page)
    if (drop.length >= pdfium.FPDF_GetPageCount(base.ptr)) {
      throw new PdfError('unknown', 'A document needs at least one page, so you can’t remove them all. Select fewer pages.')
    }
    for (const page of drop) pdfium.FPDFPage_Delete(base.ptr, page)

    // Files listed before the base go in front of it, the rest after it, so the order is kept.
    let placedBefore = 0
    for (let index = 0; index < baseIndex; index++) {
      const pages = pagesOf(index)
      importPages(pdfium, base.ptr, open[index].ptr, pages, placedBefore)
      placedBefore += pages.length
    }
    for (let index = baseIndex + 1; index < sources.length; index++) {
      importPages(pdfium, base.ptr, open[index].ptr, pagesOf(index), pdfium.FPDF_GetPageCount(base.ptr))
    }

    // A combined file should not inherit the base's password.
    if (pdfium.EPDF_IsEncrypted(base.ptr)) pdfium.EPDF_RemoveEncryption(base.ptr)
    return await saveScratch(base)
  } finally {
    for (const raw of open) raw.close()
  }
}

// --- Annotations, forms and saving (delegated to PdfiumNative) --------------

// --- Turned pages ------------------------------------------------------------
//
// On a page with a /Rotate entry EmbedPDF takes and gives points in displayed space (top-left origin,
// turn applied), which is what the UI uses, but it reports an annotation's rect as the displayed spot of
// the page-space top-left corner together with the page-space width and height. The adapter below turns
// that into the rect that is really displayed, and sets up the text and pictures of new annotations so
// they read upright on a turned page, as a viewer such as Acrobat would.

const quarterTurns = (page: PdfPageObject): number => page.rotation & 3

function displayedRect(raw: Rect, page: PdfPageObject): Rect {
  const turns = quarterTurns(page)
  if (turns === 0) return raw
  const width = page.size.width
  const height = page.size.height
  const { x, y } = raw.origin
  const left = turns === 1 ? y : turns === 2 ? width - x : height - y
  const top = turns === 1 ? x : turns === 2 ? y : width - x
  const right = left + raw.size.width
  const bottom = top - raw.size.height
  const device = (px: number, py: number): [number, number] =>
    turns === 1 ? [py, px] : turns === 2 ? [width - px, py] : [width - py, height - px]
  const [x1, y1] = device(left, top)
  const [x2, y2] = device(right, bottom)
  return { origin: { x: Math.min(x1, x2), y: Math.min(y1, y2) }, size: { width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) } }
}

/** An annotation or widget as read from a turned page, with its rects corrected. */
function readOnPage<T extends { rect: Rect; unrotatedRect?: Rect }>(item: T, page: PdfPageObject): T {
  if (quarterTurns(page) === 0) return item
  return {
    ...item,
    rect: displayedRect(item.rect, page),
    ...(item.unrotatedRect ? { unrotatedRect: displayedRect(item.unrotatedRect, page) } : {})
  }
}

/**
 * A free-text annotation placed on a turned page is rotated back by the page's turns, with the box it is
 * drawn in (the unrotated rect) the other way round for a quarter turn, so its text reads upright.
 */
function forTurnedPage(annotation: PdfAnnotationObject, page: PdfPageObject): PdfAnnotationObject {
  const turns = quarterTurns(page)
  if (turns === 0 || annotation.type !== PdfAnnotationSubtype.FREETEXT) return annotation
  const { origin, size } = annotation.rect
  const cx = origin.x + size.width / 2
  const cy = origin.y + size.height / 2
  const unrotatedRect: Rect =
    turns % 2 === 1
      ? { origin: { x: cx - size.height / 2, y: cy - size.width / 2 }, size: { width: size.height, height: size.width } }
      : annotation.rect
  return { ...annotation, rotation: (360 - turns * 90) % 360, unrotatedRect } as unknown as PdfAnnotationObject
}

/** The context of a new stamp: on a turned page its picture is turned back and wrapped as a one-page PDF. */
async function stampContextFor(annotation: PdfAnnotationObject, page: PdfPageObject, context: unknown): Promise<unknown> {
  const turns = quarterTurns(page)
  const data = (context as { data?: ArrayBuffer } | undefined)?.data
  if (turns === 0 || annotation.type !== PdfAnnotationSubtype.STAMP || !data) return context
  const bytes = new Uint8Array(data)
  const isImage = (bytes[0] === 0x89 && bytes[1] === 0x50) || (bytes[0] === 0xff && bytes[1] === 0xd8)
  if (!isImage) return context
  const { width, height } = annotation.rect.size
  return { appearance: await stampAppearancePdf(data, turns, width, height) }
}

/** The outline as the UI wants it: titles, and the page each entry goes to inside this file. */
function outlineOf(bookmarks: PdfBookmarkObject[]): OutlineItem[] {
  return bookmarks.map((bookmark) => {
    const target = bookmark.target
    let page: number | null = null
    if (target?.type === 'destination') page = target.destination.pageIndex
    else if (target?.type === 'action' && target.action.type === PdfActionType.Goto) page = target.action.destination.pageIndex
    return {
      title: bookmark.title,
      page: page !== null && page >= 0 ? page : null,
      children: outlineOf(bookmark.children ?? [])
    }
  })
}

function pageObject(docId: number, pageIndex: number): { doc: PdfDocumentObject; page: PdfPageObject } {
  const { doc } = getDocument(docId)
  const page = doc.pages[pageIndex]
  if (!page) throw new PdfError('render', 'That page isn’t in the document. Go back and try again.')
  return { doc, page }
}

async function editing(
  request: Extract<
    WorkerRequest,
    { type: 'annotations' | 'widgets' | 'outline' | 'createAnnotation' | 'updateAnnotation' | 'removeAnnotation' | 'setFormValue' | 'save' }
  >
): Promise<WorkerResult> {
  const { native } = await loadModule()
  switch (request.type) {
    case 'outline': {
      const { doc } = getDocument(request.docId)
      const { bookmarks } = await native.getBookmarks(doc).toPromise()
      return { outline: outlineOf(bookmarks) }
    }
    case 'annotations': {
      const { doc, page } = pageObject(request.docId, request.pageIndex)
      const annotations: PdfAnnotationObject[] = await native.getPageAnnotations(doc, page).toPromise()
      return { annotations: annotations.map((annotation) => readOnPage(annotation, page)) }
    }
    case 'widgets': {
      const { doc, page } = pageObject(request.docId, request.pageIndex)
      const widgets = await native.getPageAnnoWidgets(doc, page).toPromise()
      return { widgets: widgets.map((widget) => readOnPage(widget, page)) }
    }
    case 'createAnnotation': {
      const { doc, page } = pageObject(request.docId, request.pageIndex)
      const context = await stampContextFor(request.annotation, page, request.context)
      const id = await native
        .createPageAnnotation(doc, page, forTurnedPage(request.annotation, page) as never, context as never)
        .toPromise()
      return { annotationId: id }
    }
    case 'updateAnnotation': {
      const { doc, page } = pageObject(request.docId, request.pageIndex)
      return { ok: await native.updatePageAnnotation(doc, page, forTurnedPage(request.annotation, page)).toPromise() }
    }
    case 'removeAnnotation': {
      const { doc, page } = pageObject(request.docId, request.pageIndex)
      return { ok: await native.removePageAnnotation(doc, page, request.annotation).toPromise() }
    }
    case 'setFormValue': {
      const { doc, page } = pageObject(request.docId, request.pageIndex)
      return { ok: await native.setFormFieldValue(doc, page, request.widget, request.value).toPromise() }
    }
    case 'save': {
      const { doc } = getDocument(request.docId)
      return { data: await native.saveAsCopy(doc).toPromise() }
    }
  }
}

// --- Protection, redaction and hidden information ----------------------------
//
// These work on temporary documents opened through PdfiumNative, never on the open tab's own
// document, so a failure part way leaves the tab as it was. Each takes the file's bytes (saved
// from the tab, so unsaved edits are included) and returns new bytes.

interface TempDocument {
  native: PdfiumNative
  doc: PdfDocumentObject
  id: string
  close(): Promise<void>
}

let tempCounter = 0

async function openTemp(source: PdfSource): Promise<TempDocument> {
  const { native } = await loadModule()
  const id = `temp-${++tempCounter}`
  const doc = await openNative(native, id, source.data, source.password)
  return {
    native,
    doc,
    id,
    close: async () => {
      await native.closeDocument(doc).toPromise()
    }
  }
}

/** Makes sure the temporary document may have its protection changed, unlocking it with the owner password if needed. */
async function requireOwner(temp: TempDocument, ownerPassword: string | undefined): Promise<void> {
  if (!temp.doc.isEncrypted || temp.doc.isOwnerUnlocked) return
  if (!ownerPassword) {
    throw new PdfError('owner-password-required', "Enter the owner password to change this document's protection.")
  }
  if (!(await temp.native.unlockOwnerPermissions(temp.doc, ownerPassword).toPromise())) {
    throw new PdfError('wrong-owner-password', 'That owner password isn’t correct. Check it and try again.')
  }
}

async function protectDocument(source: PdfSource, request: ProtectRequest): Promise<ArrayBuffer> {
  const temp = await openTemp(source)
  try {
    await requireOwner(temp, request.currentOwnerPassword)
    if (request.mode === 'remove') {
      if (!temp.doc.isEncrypted) throw new PdfError('nothing-to-do', 'This document isn’t password protected, so there’s nothing to remove.')
      await temp.native.removeEncryption(temp.doc).toPromise()
    } else {
      if (request.ownerPassword.length === 0) {
        throw new PdfError('unknown', 'Enter an owner password to protect this document.')
      }
      const ok = await temp.native
        .setDocumentEncryption(temp.doc, request.userPassword, request.ownerPassword, request.permissions)
        .toPromise()
      if (!ok) throw new PdfError('unknown', 'Couldn’t apply password protection. Try again.')
    }
    return await temp.native.saveAsCopy(temp.doc).toPromise()
  } finally {
    await temp.close()
  }
}

async function unlockOwner(docId: number, ownerPassword: string): Promise<SecurityInfo> {
  const { native } = await loadModule()
  const { doc } = getDocument(docId)
  if (!(await native.unlockOwnerPermissions(doc, ownerPassword).toPromise())) {
    throw new PdfError('wrong-owner-password', 'That owner password isn’t correct. Check it and try again.')
  }
  const permissions = await native.getDocPermissions(doc).toPromise()
  doc.isOwnerUnlocked = true
  doc.permissions = permissions
  return { encrypted: doc.isEncrypted, ownerUnlocked: true, permissions }
}

const emptyReport = (): CleanReport => ({
  marks: 0,
  pages: 0,
  removedAnnotations: 0,
  removedGraphics: 0,
  removed: [],
  protectionRemoved: false,
  warnings: []
})

/** Opens bytes for cleaning. A protected file is first saved without its protection. */
async function loadForClean(source: PdfSource): Promise<{ doc: PDFDocument; protectionRemoved: boolean }> {
  try {
    return { doc: await loadForCleaning(source.data), protectionRemoved: false }
  } catch {
    // pdf-lib says so when it sees a protected file, but it fails with an ordinary error on some of them (UIDAI letters among them).
    // Either way PDFium can open the file, with its password, and write a copy without the protection.
  }
  const temp = await openTemp(source)
  try {
    const wasProtected = temp.doc.isEncrypted
    if (wasProtected) await temp.native.removeEncryption(temp.doc).toPromise()
    const plain = await temp.native.saveAsCopy(temp.doc).toPromise()
    try {
      return { doc: await loadForCleaning(plain), protectionRemoved: wasProtected }
    } catch {
      throw new PdfError('invalid', 'Couldn’t read this file to remove its hidden information. It may be damaged.')
    }
  } finally {
    await temp.close()
  }
}

async function inspectHidden(source: PdfSource): Promise<HiddenInspection> {
  const { doc } = await loadForClean(source)
  return inspectHiddenData(doc)
}

async function removeHidden(source: PdfSource, options: HiddenOptions): Promise<{ data: ArrayBuffer; report: CleanReport }> {
  const { doc, protectionRemoved } = await loadForClean(source)
  const { removed } = removeHiddenData(doc, options)
  const report = { ...emptyReport(), removed, protectionRemoved }
  return { data: await saveCleaned(doc), report }
}

// --- Export to Word, Excel, PowerPoint and text ------------------------------

const FONT_ITALIC_FLAG = 0x40
const MAX_EXPORT_IMAGE = 2000

/** Draws a bitmap into PNG bytes, scaled down if it is very large. */
async function bitmapToPng(source: ImageBitmap | ImageData): Promise<{ png: Uint8Array; width: number; height: number }> {
  const scale = Math.min(1, MAX_EXPORT_IMAGE / Math.max(source.width, source.height))
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  if (source instanceof ImageData) {
    const full = new OffscreenCanvas(source.width, source.height)
    full.getContext('2d')!.putImageData(source, 0, 0)
    context.drawImage(full, 0, 0, width, height)
  } else {
    context.drawImage(source, 0, 0, width, height)
  }
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return { png: new Uint8Array(await blob.arrayBuffer()), width, height }
}

/** The positioned words, and optionally the pictures, of one page. */
async function readPageContent(docId: number, pageIndex: number, withImages: boolean): Promise<PageContent> {
  const pdfium = await getPdfium()
  const document = getDocument(docId)
  const size = document.pages[pageIndex]
  const page = pdfium.FPDF_LoadPage(document.handle, pageIndex)
  if (!page || !size) throw new PdfError('render', 'Couldn’t load this page. Try again, or reopen the document.')
  const textPage = pdfium.FPDFText_LoadPage(page)
  const { malloc, free } = pdfium.pdfium.wasmExports
  const box = malloc(32)
  const nameBuffer = malloc(256)
  const colors = malloc(16)
  const flags = malloc(4)
  const mapper = createPageMapper(pdfium, page, size)
  const getValue = pdfium.pdfium.getValue
  const words: ContentWord[] = []
  const identities = new Map<number, FontIdentity | null>()
  const images: ContentImage[] = []
  try {
    let current: ContentWord | null = null
    const close = (): void => {
      if (current && current.text.trim().length > 0) words.push(current)
      current = null
    }
    const count = textPage ? pdfium.FPDFText_CountChars(textPage) : 0
    for (let index = 0; index < count; index++) {
      const code = pdfium.FPDFText_GetUnicode(textPage, index)
      if (code === 0) continue
      if (code === 32 || code === 9 || code === 10 || code === 13 || code === 160) {
        close()
        continue
      }
      // The loose box is the font's own line box, so a comma or a hyphen sits on the same line as its neighbours
      // (the tight glyph box of a comma lies below the baseline). FS_RECTF is left, top, right, bottom.
      const ok = pdfium.FPDFText_GetLooseCharBox(textPage, index, box)
      const rect = ok ? mapper.rect(getValue(box, 'float'), getValue(box + 4, 'float'), getValue(box + 8, 'float'), getValue(box + 12, 'float')) : null
      if (!rect || (rect.width <= 0 && rect.height <= 0)) {
        close()
        continue
      }
      const fontSize = visibleFontSize(pdfium, textPage, index, box) || rect.height
      const { fontName, bold, italic, color } = charStyle(pdfium, textPage, index, identities, { name: nameBuffer, flags, colors })
      const family = familyOf(fontName)
      const char = String.fromCodePoint(code)

      const joins =
        current !== null &&
        current.bold === bold &&
        current.italic === italic &&
        current.color === color &&
        Math.abs(current.size - fontSize) < 0.6 &&
        Math.abs(rect.y + rect.height / 2 - (current.y + current.height / 2)) < 0.5 * Math.max(rect.height, current.height) &&
        rect.x - (current.x + current.width) < fontSize * 0.3 &&
        rect.x - (current.x + current.width) > -fontSize * 0.5
      if (current && joins) {
        const right = Math.max(current.x + current.width, rect.x + rect.width)
        const top = Math.min(current.y, rect.y)
        const bottom = Math.max(current.y + current.height, rect.y + rect.height)
        current.text += char
        current.width = right - current.x
        current.y = top
        current.height = bottom - top
      } else {
        close()
        current = { text: char, x: rect.x, y: rect.y, width: rect.width, height: rect.height, size: fontSize, bold, italic, color, family }
      }
    }
    close()

    if (withImages) {
      const bounds = malloc(16)
      try {
        for (let index = 0; index < pdfium.FPDFPage_CountObjects(page); index++) {
          const object = pdfium.FPDFPage_GetObject(page, index)
          if (pdfium.FPDFPageObj_GetType(object) !== 3) continue
          if (!pdfium.FPDFPageObj_GetBounds(object, bounds, bounds + 4, bounds + 8, bounds + 12)) continue
          const rect = mapper.rect(getValue(bounds, 'float'), getValue(bounds + 12, 'float'), getValue(bounds + 8, 'float'), getValue(bounds + 4, 'float'))
          if (rect.width < 8 || rect.height < 8) continue
          const bitmap = pdfium.FPDFImageObj_GetRenderedBitmap(document.handle, page, object)
          if (!bitmap) continue
          try {
            const width = pdfium.FPDFBitmap_GetWidth(bitmap)
            const height = pdfium.FPDFBitmap_GetHeight(bitmap)
            const stride = pdfium.FPDFBitmap_GetStride(bitmap)
            const format = pdfium.FPDFBitmap_GetFormat(bitmap)
            const source = heap(pdfium).subarray(pdfium.FPDFBitmap_GetBuffer(bitmap), pdfium.FPDFBitmap_GetBuffer(bitmap) + stride * height)
            const rgba = new Uint8ClampedArray(width * height * 4)
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                const from = y * stride + x * (format === 1 ? 1 : format === 2 ? 3 : 4)
                const to = (y * width + x) * 4
                if (format === 1) {
                  rgba[to] = rgba[to + 1] = rgba[to + 2] = source[from]
                  rgba[to + 3] = 255
                } else {
                  rgba[to] = source[from + 2]
                  rgba[to + 1] = source[from + 1]
                  rgba[to + 2] = source[from]
                  rgba[to + 3] = format === 4 ? source[from + 3] : 255
                }
              }
            }
            const encoded = await bitmapToPng(new ImageData(rgba, width, height))
            images.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height, png: encoded.png, pixelWidth: encoded.width, pixelHeight: encoded.height })
          } finally {
            pdfium.FPDFBitmap_Destroy(bitmap)
          }
        }
      } finally {
        free(bounds)
      }
    }
  } finally {
    mapper.free()
    free(box)
    free(nameBuffer)
    free(colors)
    free(flags)
    if (textPage) pdfium.FPDFText_ClosePage(textPage)
    pdfium.FPDF_ClosePage(page)
  }
  return { index: pageIndex, width: size.width, height: size.height, words, images }
}

async function pageJpeg(docId: number, pageIndex: number, size: PageSize): Promise<Uint8Array> {
  const bitmap = await renderPage({ id: 0, type: 'render', docId, pageIndex, width: Math.min(2400, Math.round((size.width * 150) / 72)), priority: 0 })
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0)
    return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer())
  } finally {
    bitmap.close()
  }
}

async function exportDocument(docId: number, options: ExportOptions): Promise<{ data: ArrayBuffer; exported: ExportReport }> {
  const document = getDocument(docId)
  const indexes = options.pages ?? Array.from({ length: document.pages.length }, (_, index) => index)
  if (indexes.length === 0) throw new PdfError('unknown', 'Select at least one page to export.')
  const pictures = options.format === 'pptx' && options.slides === 'pictures'
  const withImages = (options.format === 'docx' || (options.format === 'pptx' && !pictures)) && options.includeImages
  const contents: PageContent[] = []
  for (const index of indexes) {
    contents.push(await readPageContent(docId, index, withImages))
    await nextTurn()
  }
  const body = bodySizeOf(contents)
  const pages: PageBlocks[] = []
  const report: ExportReport = { pages: contents.length, words: 0, tables: 0, images: 0 }
  for (const content of contents) {
    const blocks = analyzePage(content, body, withImages)
    report.words += content.words.length
    report.tables += blocks.filter((block) => block.kind === 'table').length
    report.images += blocks.filter((block) => block.kind === 'image').length
    pages.push({
      index: content.index,
      width: content.width,
      height: content.height,
      blocks,
      picture: pictures ? await pageJpeg(docId, content.index, document.pages[content.index]) : undefined
    })
  }
  const bytes =
    options.format === 'docx'
      ? writeDocx(pages)
      : options.format === 'xlsx'
        ? writeXlsx(pages)
        : options.format === 'pptx'
          ? writePptx(pages, pictures ? 'pictures' : 'editable')
          : writeText(pages)
  return { data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, exported: report }
}

// --- PDF/A and comparing ----------------------------------------------------

async function pdfaCheck(source: PdfSource): Promise<PdfAReport> {
  const { doc, protectionRemoved } = await loadForClean(source)
  return checkPdfA(doc, protectionRemoved)
}

async function pdfaConvert(source: PdfSource, profile: ArrayBuffer): Promise<{ data: ArrayBuffer; changes: string[]; pdfa: PdfAReport }> {
  const { doc, protectionRemoved } = await loadForClean(source)
  const before = checkPdfA(doc, protectionRemoved)
  if (!before.convertible) {
    throw new PdfError('unknown', `Folio can’t convert this file to PDF/A. ${before.issues.filter((issue) => issue.level === 'blocking').map((issue) => issue.message).join(' ')}`)
  }
  const changes = makePdfA(doc, new Uint8Array(profile))
  if (protectionRemoved) changes.unshift('Removed the password protection')
  pruneUnreachable(doc)
  const data = await saveCleaned(doc)
  const after = checkPdfA(await loadForCleaning(data.slice(0)), false)
  return { data, changes, pdfa: after }
}

async function readDocumentWords(docId: number): Promise<DocumentWords> {
  const document = getDocument(docId)
  const pages: DocumentWords['pages'] = []
  for (let index = 0; index < document.pages.length; index++) {
    const content = await readPageContent(docId, index, false)
    // Reading order: lines top to bottom, left to right within a line.
    const ordered = buildLines(content.words).flatMap((line) => line.words)
    pages.push({
      index,
      width: content.width,
      height: content.height,
      words: ordered.map((word) => ({ text: word.text, x: word.x, y: word.y, width: word.width, height: word.height }))
    })
    await nextTurn()
  }
  return { pages }
}

// --- Editing text -----------------------------------------------------------
//
// A PDF does not keep text as editable lines, and the fonts it embeds usually hold only the letters
// that were used. So editing a block removes the text objects that make up its lines and writes new ones, in a
// font chosen by the editor (a standard one, or a TrueType font from Windows embedded whole).

const PAGE_OBJECT_TEXT = 1

const FPDF_FONT_TRUETYPE = 2

/**
 * Takes the lines of text blocks out of a page and writes new ones in their place. The caller has already laid the
 * text out (where each line starts, its baseline, how wide it is), so this only needs to remove the old text objects,
 * load the font and put one text object per line. A font from Windows is embedded whole; a standard one is not.
 */
async function editText(source: PdfSource, edits: TextEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }> {
  const temp = await openTemp(source)
  try {
    const result = await editTextIn(temp, edits)
    return { data: await temp.native.saveAsCopy(temp.doc).toPromise(), ...result }
  } finally {
    await temp.close()
  }
}

/** A document the edit functions work on: a temporary copy of some bytes, or the open document itself. */
interface EditTarget {
  native: PdfiumNative
  doc: PdfDocumentObject
  id: string
}

/** The text edit itself, made on a document in memory (the caller decides whether to save it). */
async function editTextIn(temp: EditTarget, edits: TextEdit[]): Promise<{ edited: number; notes: string[] }> {
  const pdfium = await getPdfium()
  const notes: string[] = []
  let edited = 0
  {
    const { native, doc } = temp
    const context = (native as unknown as NativeInternals).cache.getContext(temp.id)
    if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
    const { malloc, free } = pdfium.pdfium.wasmExports
    const getValue = pdfium.pdfium.getValue
    const buffer = malloc(96)

    const byPage = new Map<number, TextEdit[]>()
    for (const edit of edits) byPage.set(edit.page, [...(byPage.get(edit.page) ?? []), edit])

    // A font is loaded once per file, however many blocks use it.
    const loaded = new Map<string, number>()
    const loadFont = (choice: TextEdit['font']): number => {
      if ('standard' in choice) {
        const key = `standard:${choice.standard}`
        if (!loaded.has(key)) loaded.set(key, pdfium.FPDFText_LoadStandardFont(context.docPtr, choice.standard))
        return loaded.get(key)!
      }
      const key = `data:${choice.data.byteLength}:${new Uint8Array(choice.data, 0, Math.min(64, choice.data.byteLength)).join(',')}`
      if (!loaded.has(key)) {
        const bytes = new Uint8Array(choice.data)
        const pointer = malloc(bytes.length)
        try {
          heap(pdfium).set(bytes, pointer)
          // A composite (CID) font, so letters beyond Western European work too.
          loaded.set(key, pdfium.FPDFText_LoadFont(context.docPtr, pointer, bytes.length, FPDF_FONT_TRUETYPE, true))
        } finally {
          free(pointer)
        }
      }
      return loaded.get(key)!
    }

    for (const [pageIndex, pageEdits] of byPage) {
      const page = doc.pages[pageIndex]
      if (!page) continue
      if (page.rotation !== 0) {
        notes.push(`Page ${pageIndex + 1} is rotated, so its text can’t be edited yet.`)
        continue
      }
      const pageContext = context.acquirePage(pageIndex)
      try {
        const pagePtr = pageContext.pagePtr
        const sizeX = Math.round(page.size.width * DEVICE_UNITS)
        const sizeY = Math.round(page.size.height * DEVICE_UNITS)
        const toPage = (x: number, y: number): [number, number] => {
          pdfium.FPDF_DeviceToPage(pagePtr, 0, 0, sizeX, sizeY, 0, Math.round(x * DEVICE_UNITS), Math.round(y * DEVICE_UNITS), buffer, buffer + 8)
          return [getValue(buffer, 'double'), getValue(buffer + 8, 'double')]
        }

        const mapper = createPageMapper(pdfium, pagePtr, page.size)
        for (const edit of pageEdits) {
          // The text objects whose middle lies in one of the block's old lines (the lines turned about the pivot, when the block is turned).
          const regions = edit.remove.map((rect) => {
            const [x1, y1] = toPage(rect.x, rect.y)
            const [x2, y2] = toPage(rect.x + rect.width, rect.y + rect.height)
            return { left: Math.min(x1, x2), right: Math.max(x1, x2), bottom: Math.min(y1, y2), top: Math.max(y1, y2) }
          })
          const found: number[] = []
          for (let index = pdfium.FPDFPage_CountObjects(pagePtr) - 1; index >= 0; index--) {
            const object = pdfium.FPDFPage_GetObject(pagePtr, index)
            if (pdfium.FPDFPageObj_GetType(object) !== PAGE_OBJECT_TEXT) continue
            if (!pdfium.FPDFPageObj_GetBounds(object, buffer + 64, buffer + 68, buffer + 72, buffer + 76)) continue
            const centreX = (getValue(buffer + 64, 'float') + getValue(buffer + 72, 'float')) / 2
            const centreY = (getValue(buffer + 68, 'float') + getValue(buffer + 76, 'float')) / 2
            if (edit.oldAngle === 0) {
              if (regions.some((r) => centreX >= r.left - 1 && centreX <= r.right + 1 && centreY >= r.bottom && centreY <= r.top)) found.push(object)
            } else {
              const [shownX, shownY] = mapper.point(centreX, centreY)
              const [dx, dy] = turn(shownX - edit.oldPivot.x, shownY - edit.oldPivot.y, -edit.oldAngle)
              const x = edit.oldPivot.x + dx
              const y = edit.oldPivot.y + dy
              if (edit.remove.some((r) => x >= r.x - 2 && x <= r.x + r.width + 2 && y >= r.y - 0.2 * r.height && y <= r.y + r.height + 0.2 * r.height)) found.push(object)
            }
          }
          // New text (nothing to take out) is just added.
          if (found.length === 0 && edit.remove.length > 0) {
            notes.push(`Page ${pageIndex + 1}: couldn’t find the text to change. It may have moved or been edited already.`)
            continue
          }
          // New text keeps the see-through-ness the old text had (a watermark, say).
          let alpha = 255
          if (found.length > 0 && pdfium.FPDFPageObj_GetFillColor(found[0], buffer + 80, buffer + 84, buffer + 88, buffer + 92)) alpha = getValue(buffer + 92, 'i32') & 255
          for (const object of found) {
            if (pdfium.FPDFPage_RemoveObject(pagePtr, object)) pdfium.FPDFPageObj_Destroy(object)
          }

          const cos = Math.cos((edit.angle * Math.PI) / 180)
          const sin = Math.sin((edit.angle * Math.PI) / 180)
          const mark = (object: number): void => {
            if (!edit.artifact) return
            const handle = pdfium.FPDFPageObj_AddMark(object, 'Artifact')
            if (!handle) return
            pdfium.FPDFPageObjMark_SetStringParam(context.docPtr, object, handle, 'PsBox', edit.artifact.id)
            pdfium.FPDFPageObjMark_SetStringParam(context.docPtr, object, handle, 'PsKind', edit.artifact.kind)
            pdfium.FPDFPageObjMark_SetStringParam(context.docPtr, object, handle, 'PsTemplate', edit.artifact.template)
            pdfium.FPDFPageObjMark_SetStringParam(context.docPtr, object, handle, 'PsPos', edit.artifact.position)
          }
          for (const line of edit.lines) {
            // A line without styled stretches is one stretch in the edit's own font, size and colour.
            const segments: LaidSegment[] =
              line.segments ??
              (line.text.trim().length > 0 ? [{ text: line.text, x: line.x, width: line.width, font: -1, size: edit.size, color: edit.color, underline: edit.underline, hscale: 1, rise: 0 }] : [])
            for (const segment of segments) {
              if (segment.text.trim().length === 0) continue
              const font = loadFont(segment.font < 0 ? edit.font : ((edit.fonts ?? [])[segment.font] ?? edit.font))
              const object = pdfium.FPDFPageObj_CreateTextObj(context.docPtr, font, segment.size)
              const text = segment.text.replace(/[\r\n\t]+/g, ' ')
              const units = malloc((text.length + 1) * 2)
              try {
                const view = new Uint16Array(heap(pdfium).buffer, units, text.length + 1)
                for (let i = 0; i < text.length; i++) view[i] = text.charCodeAt(i)
                view[text.length] = 0
                pdfium.FPDFText_SetText(object, units)
              } finally {
                free(units)
              }
              const rgb = [(segment.color >> 16) & 255, (segment.color >> 8) & 255, segment.color & 255]
              pdfium.FPDFPageObj_SetFillColor(object, rgb[0], rgb[1], rgb[2], alpha)
              // The stretch's start on the page: turned about the pivot when the block is turned. Then the text is turned the same way (clockwise on screen).
              const [turnedX, turnedY] = turn(segment.x - edit.pivot.x, line.baseline - segment.rise - edit.pivot.y, edit.angle)
              const [e, f] = toPage(edit.pivot.x + turnedX, edit.pivot.y + turnedY)
              const stretch = segment.hscale
              pdfium.FPDFPageObj_Transform(object, stretch * cos, -stretch * sin, sin, cos, e, f)
              mark(object)
              pdfium.FPDFPage_InsertObject(pagePtr, object)

              if (segment.underline) {
                // A thin filled bar a little below the baseline, the width of the stretch.
                const thickness = Math.max(0.5, segment.size * 0.06)
                const bar = pdfium.FPDFPageObj_CreateNewRect(0, -segment.size * 0.14 - thickness, segment.width, thickness)
                pdfium.FPDFPageObj_SetFillColor(bar, rgb[0], rgb[1], rgb[2], alpha)
                pdfium.FPDFPath_SetDrawMode(bar, 1, false)
                pdfium.FPDFPageObj_Transform(bar, cos, -sin, sin, cos, e, f)
                pdfium.FPDFPage_InsertObject(pagePtr, bar)
              }
            }
          }
          edited++
        }
        mapper.free()
        pdfium.FPDFPage_GenerateContent(pagePtr)
      } finally {
        pageContext.release()
      }
    }
    free(buffer)
    if (edited === 0) throw new PdfError('nothing-to-do', notes[0] ?? 'No changes were made. Check your selection and try again.')
    return { edited, notes }
  }
}

/** Draws lines and outlines on an unturned page as paths (page content, not annotations). */
async function addShapes(source: PdfSource, pageIndex: number, shapes: PageShape[]): Promise<ArrayBuffer> {
  const temp = await openTemp(source)
  try {
    await addShapesIn(temp, pageIndex, shapes)
    return await temp.native.saveAsCopy(temp.doc).toPromise()
  } finally {
    await temp.close()
  }
}

async function addShapesIn(temp: EditTarget, pageIndex: number, shapes: PageShape[]): Promise<void> {
  const pdfium = await getPdfium()
  {
    const { native, doc } = temp
    const context = (native as unknown as NativeInternals).cache.getContext(temp.id)
    if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
    const page = doc.pages[pageIndex]
    if (!page) throw new PdfError('invalid', 'That page isn’t in the document. Go back and try again.')
    if (page.rotation !== 0) throw new PdfError('invalid', `Page ${pageIndex + 1} is rotated, so redaction marks can’t be added yet. Set the page’s rotation to 0° and try again.`)
    const { malloc, free } = pdfium.pdfium.wasmExports
    const getValue = pdfium.pdfium.getValue
    const buffer = malloc(16)
    const pageContext = context.acquirePage(pageIndex)
    try {
      const pagePtr = pageContext.pagePtr
      const sizeX = Math.round(page.size.width * DEVICE_UNITS)
      const sizeY = Math.round(page.size.height * DEVICE_UNITS)
      const toPage = (x: number, y: number): [number, number] => {
        pdfium.FPDF_DeviceToPage(pagePtr, 0, 0, sizeX, sizeY, 0, Math.round(x * DEVICE_UNITS), Math.round(y * DEVICE_UNITS), buffer, buffer + 8)
        return [getValue(buffer, 'double'), getValue(buffer + 8, 'double')]
      }
      for (const shape of shapes) {
        if (shape.points.length < 2) continue
        const [x0, y0] = toPage(shape.points[0].x, shape.points[0].y)
        const path = pdfium.FPDFPageObj_CreateNewPath(x0, y0)
        for (const point of shape.points.slice(1)) {
          const [x, y] = toPage(point.x, point.y)
          pdfium.FPDFPath_LineTo(path, x, y)
        }
        if (shape.closed) pdfium.FPDFPath_Close(path)
        for (const extra of shape.subpaths ?? []) {
          if (extra.length < 2) continue
          const [sx, sy] = toPage(extra[0].x, extra[0].y)
          pdfium.FPDFPath_MoveTo(path, sx, sy)
          for (const point of extra.slice(1)) {
            const [x, y] = toPage(point.x, point.y)
            pdfium.FPDFPath_LineTo(path, x, y)
          }
          if (shape.closed) pdfium.FPDFPath_Close(path)
        }
        const [r, g, b] = [(shape.color >> 16) & 255, (shape.color >> 8) & 255, shape.color & 255]
        pdfium.FPDFPageObj_SetStrokeColor(path, r, g, b, 255)
        pdfium.FPDFPageObj_SetStrokeWidth(path, shape.width)
        pdfium.FPDFPageObj_SetLineCap(path, 1)
        pdfium.FPDFPageObj_SetLineJoin(path, 1)
        if (shape.fill) pdfium.FPDFPageObj_SetFillColor(path, r, g, b, 255)
        pdfium.FPDFPath_SetDrawMode(path, shape.fill ? 1 : 0, true)
        pdfium.FPDFPageObj_AddMark(path, 'PsFill')
        pdfium.FPDFPage_InsertObject(pagePtr, path)
      }
      pdfium.FPDFPage_GenerateContent(pagePtr)
    } finally {
      pageContext.release()
      free(buffer)
    }
  }
}

/** A picture's pixels, decoded: what `addPictureIn` draws. */
interface DecodedPicture {
  width: number
  height: number
  rgba: Uint8ClampedArray
}

async function decodePicture(image: NewImage): Promise<DecodedPicture> {
  const source = await createImageBitmap(new Blob([image.data], { type: image.format === 'jpg' ? 'image/jpeg' : 'image/png' }))
  try {
    const canvas = new OffscreenCanvas(source.width, source.height)
    const context = canvas.getContext('2d')
    if (!context) throw new PdfError('invalid', 'Folio couldn’t read that picture. Try another file.')
    context.drawImage(source, 0, 0)
    const pixels = context.getImageData(0, 0, source.width, source.height)
    return { width: source.width, height: source.height, rgba: pixels.data }
  } finally {
    source.close()
  }
}

/** Puts a picture (a signature, say) on an unturned page as an image object that fills the box, marked as Fill & Sign's own. */
async function addPictureIn(temp: EditTarget, image: NewImage, picture: DecodedPicture): Promise<void> {
  const pdfium = await getPdfium()
  const context = (temp.native as unknown as NativeInternals).cache.getContext(temp.id)
  if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
  const page = temp.doc.pages[image.page]
  if (!page) throw new PdfError('invalid', 'That page isn’t in the document. Go back and try again.')
  if (page.rotation !== 0) throw new PdfError('invalid', 'Images can’t be added to rotated pages yet. Set the page’s rotation to 0° and try again.')

  const { malloc, free } = pdfium.pdfium.wasmExports
  const getValue = pdfium.pdfium.getValue
  const buffer = malloc(16)
  const pageContext = context.acquirePage(image.page)
  try {
    const pagePtr = pageContext.pagePtr
    const sizeX = Math.round(page.size.width * DEVICE_UNITS)
    const sizeY = Math.round(page.size.height * DEVICE_UNITS)
    const toPage = (x: number, y: number): [number, number] => {
      pdfium.FPDF_DeviceToPage(pagePtr, 0, 0, sizeX, sizeY, 0, Math.round(x * DEVICE_UNITS), Math.round(y * DEVICE_UNITS), buffer, buffer + 8)
      return [getValue(buffer, 'double'), getValue(buffer + 8, 'double')]
    }

    // PDFium's bitmaps are blue-green-red-alpha, the canvas's red-green-blue-alpha.
    const bitmap = pdfium.FPDFBitmap_Create(picture.width, picture.height, 1)
    if (!bitmap) throw new PdfError('render', 'Not enough memory to add this picture. Close other tabs or apps and try again.')
    const object = pdfium.FPDFPageObj_NewImageObj(context.docPtr)
    try {
      const pixels = pdfium.FPDFBitmap_GetBuffer(bitmap)
      const stride = pdfium.FPDFBitmap_GetStride(bitmap)
      const source = new Uint32Array(picture.rgba.buffer, picture.rgba.byteOffset, picture.width * picture.height)
      for (let y = 0; y < picture.height; y++) {
        const row = new Uint32Array(heap(pdfium).buffer, pixels + y * stride, picture.width)
        const base = y * picture.width
        for (let x = 0; x < picture.width; x++) {
          const v = source[base + x]
          row[x] = (v & 0xff00ff00) | ((v & 0xff) << 16) | ((v >>> 16) & 0xff)
        }
      }
      if (!pdfium.FPDFImageObj_SetBitmap(0, 0, object, bitmap)) throw new PdfError('invalid', 'Folio couldn’t add that picture. Try another file.')
    } finally {
      pdfium.FPDFBitmap_Destroy(bitmap)
    }
    // The picture is a unit square until it is scaled and moved to the box (page space runs upward from the lower left).
    const [left, bottom] = toPage(image.rect.x, image.rect.y + image.rect.height)
    const [right, top] = toPage(image.rect.x + image.rect.width, image.rect.y)
    pdfium.FPDFPageObj_Transform(object, right - left, 0, 0, top - bottom, left, bottom)
    if (image.tagged) pdfium.FPDFPageObj_AddMark(object, 'PsFill')
    pdfium.FPDFPage_InsertObject(pagePtr, object)
    pdfium.FPDFPage_GenerateContent(pagePtr)
  } finally {
    pageContext.release()
    free(buffer)
  }
}

/**
 * Puts Fill & Sign content straight onto a page of the open document: no file is saved, opened or rebuilt, so it costs what
 * the content costs, not what the file's size costs. Resolves to how many page objects were added, which is how undo takes
 * them off again (they are the last ones on the page).
 */
async function fillLive(docId: number, fill: LiveFill): Promise<{ page: number; added: number }> {
  const pdfium = await getPdfium()
  const { native } = await loadModule()
  const loaded = getDocument(docId)
  const target: EditTarget = { native, doc: loaded.doc, id: loaded.doc.id }
  const context = (native as unknown as NativeInternals).cache.getContext(loaded.doc.id)
  if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
  const page = fill.kind === 'text' ? (fill.edits[0]?.page ?? 0) : fill.kind === 'shapes' ? fill.page : fill.image.page
  // Decoding takes a while; do it before the page is held.
  const picture = fill.kind === 'picture' ? await decodePicture(fill.image) : null
  const pageContext = context.acquirePage(page)
  try {
    const before = pdfium.FPDFPage_CountObjects(pageContext.pagePtr)
    if (fill.kind === 'text') await editTextIn(target, fill.edits)
    else if (fill.kind === 'shapes') await addShapesIn(target, fill.page, fill.shapes)
    else await addPictureIn(target, fill.image, picture!)
    return { page, added: pdfium.FPDFPage_CountObjects(pageContext.pagePtr) - before }
  } finally {
    pageContext.release()
  }
}

/** Takes the last `count` page objects off a page (what `fillLive` put there). */
async function dropObjects(docId: number, page: number, count: number): Promise<void> {
  const pdfium = await getPdfium()
  const { native } = await loadModule()
  const loaded = getDocument(docId)
  const context = (native as unknown as NativeInternals).cache.getContext(loaded.doc.id)
  if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')
  const pageContext = context.acquirePage(page)
  try {
    const pagePtr = pageContext.pagePtr
    for (let index = pdfium.FPDFPage_CountObjects(pagePtr) - 1, left = count; index >= 0 && left > 0; index--, left--) {
      const object = pdfium.FPDFPage_GetObject(pagePtr, index)
      if (pdfium.FPDFPage_RemoveObject(pagePtr, object)) pdfium.FPDFPageObj_Destroy(object)
    }
    pdfium.FPDFPage_GenerateContent(pagePtr)
  } finally {
    pageContext.release()
  }
}

/** Makes a file smaller; hands back the original bytes if the result is not smaller. */
async function compressDocument(
  source: PdfSource,
  options: CompressOptions
): Promise<{ data: ArrayBuffer; compression: CompressReport }> {
  const before = source.data.byteLength
  const { doc, protectionRemoved } = await loadForClean(source)
  const report: CompressReport = {
    before,
    after: before,
    imagesSeen: 0,
    imagesChanged: 0,
    streamsCompressed: 0,
    unusedRemoved: 0,
    removed: [],
    protectionRemoved
  }
  if (options.hidden) report.removed = removeHiddenData(doc, options.hidden).removed
  await compressStreams(doc, options, report)
  report.unusedRemoved = pruneUnreachable(doc)
  const data = await saveCleaned(doc)
  // A protected file only counts as smaller if it is smaller once it has lost its protection too.
  if (data.byteLength >= before && !protectionRemoved && report.removed.length === 0) {
    return { data: source.data, compression: report }
  }
  report.after = data.byteLength
  return { data, compression: report }
}

async function addText(
  source: PdfSource,
  pages: TextLayerPage[]
): Promise<{ data: ArrayBuffer; placed: number; protectionRemoved: boolean }> {
  const { doc, protectionRemoved } = await loadForClean(source)
  const placed = await drawTextLayer(doc, pages)
  return { data: await saveCleaned(doc), placed, protectionRemoved }
}

const PAGE_OBJECT_PATH = 2

/** The areas a redaction mark covers, in displayed points from the top-left. */
const markAreas = (mark: PdfAnnotationObject): Rect[] => {
  const segments = (mark as { segmentRects?: Rect[] }).segmentRects
  return segments && segments.length > 0 ? segments : [mark.rect]
}

function overlap(a: Rect, b: Rect): number {
  const width = Math.min(a.origin.x + a.size.width, b.origin.x + b.size.width) - Math.max(a.origin.x, b.origin.x)
  const height = Math.min(a.origin.y + a.size.height, b.origin.y + b.size.height) - Math.max(a.origin.y, b.origin.y)
  return width > 0 && height > 0 ? width * height : 0
}

/**
 * Removes the vector shapes that lie under the marks of an unrotated page, because PDFium's
 * redaction clears text and image pixels but only paints over paths. A shape goes when it sits
 * inside a mark, or when it is mostly under one; a large shape that merely passes through (a
 * table border, a page background) stays and is covered by the mark's fill.
 */
function removeGraphicsUnder(
  pdfium: WrappedPdfiumModule,
  context: NativeContext,
  page: PdfPageObject,
  areas: Rect[]
): number {
  const pageContext = context.acquirePage(page.index)
  const { malloc, free } = pdfium.pdfium.wasmExports
  const buffer = malloc(32)
  let removed = 0
  try {
    const pagePtr = pageContext.pagePtr
    const sizeX = Math.round(page.size.width * DEVICE_UNITS)
    const sizeY = Math.round(page.size.height * DEVICE_UNITS)
    // Displayed points (top-left origin) to page space (bottom-left origin).
    const toPage = (x: number, y: number): [number, number] => {
      pdfium.FPDF_DeviceToPage(
        pagePtr,
        0,
        0,
        sizeX,
        sizeY,
        0,
        Math.round(x * DEVICE_UNITS),
        Math.round(y * DEVICE_UNITS),
        buffer,
        buffer + 8
      )
      return [pdfium.pdfium.getValue(buffer, 'double'), pdfium.pdfium.getValue(buffer + 8, 'double')]
    }
    const regions = areas.map((area) => {
      const [x1, y1] = toPage(area.origin.x, area.origin.y)
      const [x2, y2] = toPage(area.origin.x + area.size.width, area.origin.y + area.size.height)
      return { left: Math.min(x1, x2), right: Math.max(x1, x2), bottom: Math.min(y1, y2), top: Math.max(y1, y2) }
    })

    const box = buffer + 16
    for (let index = pdfium.FPDFPage_CountObjects(pagePtr) - 1; index >= 0; index--) {
      const object = pdfium.FPDFPage_GetObject(pagePtr, index)
      if (pdfium.FPDFPageObj_GetType(object) !== PAGE_OBJECT_PATH) continue
      if (!pdfium.FPDFPageObj_GetBounds(object, box, box + 4, box + 8, box + 12)) continue
      const left = pdfium.pdfium.getValue(box, 'float')
      const bottom = pdfium.pdfium.getValue(box + 4, 'float')
      const right = pdfium.pdfium.getValue(box + 8, 'float')
      const top = pdfium.pdfium.getValue(box + 12, 'float')
      const width = right - left
      const height = top - bottom
      const goes = regions.some((region) => {
        const inside =
          left >= region.left - 0.5 &&
          right <= region.right + 0.5 &&
          bottom >= region.bottom - 0.5 &&
          top <= region.top + 0.5
        if (inside) return true
        // Thin lines must lie wholly inside, or a border crossing a mark would vanish entirely.
        if (width < 1 || height < 1) return false
        const covered =
          Math.max(0, Math.min(right, region.right) - Math.max(left, region.left)) *
          Math.max(0, Math.min(top, region.top) - Math.max(bottom, region.bottom))
        return covered > 0 && width * height <= 2 * covered
      })
      if (goes && pdfium.FPDFPage_RemoveObject(pagePtr, object)) {
        pdfium.FPDFPageObj_Destroy(object)
        removed++
      }
    }
    if (removed > 0) pdfium.FPDFPage_GenerateContent(pagePtr)
  } finally {
    free(buffer)
    pageContext.release()
  }
  return removed
}

async function applyRedactions(source: PdfSource, options: RedactOptions): Promise<{ data: ArrayBuffer; report: CleanReport }> {
  const pdfium = await getPdfium()
  const report = emptyReport()
  const temp = await openTemp(source)
  let bytes: ArrayBuffer
  try {
    const { native, doc } = temp
    const context = (native as unknown as NativeInternals).cache.getContext(temp.id)
    if (!context) throw new PdfError('invalid', 'Folio couldn’t open this document. Close it, then open it again.')

    for (const page of doc.pages) {
      const annotations: PdfAnnotationObject[] = await native.getPageAnnotations(doc, page).toPromise()
      const marks = annotations.filter((annotation) => annotation.type === PdfAnnotationSubtype.REDACT)
      if (marks.length === 0) continue
      const areas = marks.flatMap(markAreas)
      report.marks += marks.length
      report.pages++

      // Comments, links and form fields under a mark would still show what was hidden.
      for (const annotation of annotations) {
        if (annotation.type === PdfAnnotationSubtype.REDACT) continue
        const shown = readOnPage(annotation, page).rect
        if (areas.some((area) => overlap(area, shown) > 0)) {
          if (await native.removePageAnnotation(doc, page, annotation).toPromise()) report.removedAnnotations++
        }
      }
      if (page.rotation === 0) {
        report.removedGraphics += removeGraphicsUnder(pdfium, context, page, areas)
      } else {
        report.warnings.push(
          `Page ${page.index + 1} is rotated, so shapes under its redaction marks were covered but not removed from the file.`
        )
      }
      await native.applyAllRedactions(doc, page).toPromise()
    }
    if (report.marks === 0) throw new PdfError('nothing-to-do', 'No redaction marks found. Mark the content you want to remove, then apply redaction.')

    if (doc.isEncrypted) {
      await native.removeEncryption(doc).toPromise()
      report.protectionRemoved = true
    }
    bytes = await native.saveAsCopy(doc).toPromise()
  } finally {
    await temp.close()
  }

  // PDFium leaves objects it no longer uses in the file, and form fields whose widget was
  // removed; this second pass drops both and, when asked, the hidden information too.
  try {
    const cleaned = await loadForCleaning(bytes)
    removeOrphanFields(cleaned)
    if (options.hidden) report.removed = removeHiddenData(cleaned, options.hidden).removed
    else pruneUnreachable(cleaned)
    bytes = await saveCleaned(cleaned)
  } catch (error) {
    report.warnings.push(
      `The marked content was removed, but Folio couldn’t clear leftover data${options.hidden ? ' or remove hidden information' : ''}. Check the saved file before you share it. (${String(error)})`
    )
  }
  return { data: bytes, report }
}

// --- Message handling -------------------------------------------------------

const ctx = self as unknown as DedicatedWorkerGlobalScope
const renderQueue: RenderRequest[] = []
let pumping = false

function reply(message: WorkerResponse, transfer: Transferable[] = []): void {
  ctx.postMessage(message, transfer)
}

function replyError(id: number, error: unknown): void {
  const reason = taskReason(error)
  if (error instanceof PdfError) {
    reply({ id, ok: false, error: { code: error.code, message: error.message } })
  } else if (reason) {
    reply({ id, ok: false, error: { code: 'unknown', message: reason.message || `Something went wrong in the PDF engine (code ${reason.code}). Try again.` } })
  } else {
    reply({ id, ok: false, error: { code: 'unknown', message: `Something went wrong. Try again. (${String(error)})` } })
  }
}

function respondWith(id: number, work: Promise<WorkerResult>): void {
  work.then(
    (result) => {
      // A saved file can be large, so hand its buffer over instead of copying it.
      const transfer: Transferable[] = []
      if (result && 'data' in result && result.data instanceof ArrayBuffer) transfer.push(result.data)
      if (result && 'files' in result) transfer.push(...result.files)
      reply({ id, ok: true, result }, transfer)
    },
    (error) => replyError(id, error)
  )
}

/** Runs queued renders one at a time, yielding so cancel messages can arrive. */
async function pumpRenders(): Promise<void> {
  if (pumping) return
  pumping = true
  try {
    while (renderQueue.length > 0) {
      // Lowest priority number first; among equals, the newest request first.
      let best = 0
      for (let i = 1; i < renderQueue.length; i++) {
        if (renderQueue[i].priority <= renderQueue[best].priority) best = i
      }
      const [request] = renderQueue.splice(best, 1)
      try {
        const bitmap = await renderPage(request)
        reply({ id: request.id, ok: true, result: { bitmap } }, [bitmap])
      } catch (error) {
        replyError(request.id, error)
      }
      await nextTurn()
    }
  } finally {
    pumping = false
  }
}

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data
  switch (message.type) {
    case 'open':
      respondWith(message.id, openDocument(message.data, message.password))
      break
    case 'render':
      renderQueue.push(message)
      void pumpRenders()
      break
    case 'editImagesLive':
      respondWith(message.id, editImagesLive(message.docId, message.edits))
      break
    case 'fillLive':
      respondWith(message.id, fillLive(message.docId, message.fill))
      break
    case 'dropObjects':
      respondWith(message.id, dropObjects(message.docId, message.page, message.count).then(() => null))
      break
    case 'text':
      respondWith(
        message.id,
        getPageText(message.docId, message.pageIndex).then((lines) => ({ lines }))
      )
      break
    case 'blocks':
      respondWith(
        message.id,
        getTextBlocks(message.docId, message.pageIndex).then((blocks) => ({ blocks }))
      )
      break
    case 'artifactPages':
      respondWith(
        message.id,
        findArtifactPages(message.docId, message.artifactId).then((pages) => ({ pages }))
      )
      break
    case 'pageImages':
      respondWith(
        message.id,
        getPageImages(message.docId, message.pageIndex).then((images) => ({ images }))
      )
      break
    case 'pageObjects':
      respondWith(
        message.id,
        getPageObjects(message.docId, message.pageIndex).then((objects) => ({ objects }))
      )
      break
    case 'editObjects':
      respondWith(message.id, editObjects(message.source, message.edits))
      break
    case 'pageLinks':
      respondWith(
        message.id,
        getPageLinks(message.docId, message.pageIndex).then((links) => ({ links }))
      )
      break
    case 'addLink':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          addLink(doc, message.link)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'removeLink':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          removeLink(doc, message.page, message.rect)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'addButton':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          await addButton(doc, message.button)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'addShapes':
      respondWith(
        message.id,
        addShapes(message.source, message.page, message.shapes).then((data) => ({ data }))
      )
      break
    case 'removeFormFields':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          removeFormFields(doc, message.fields)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'addFormField':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          await addFormField(doc, message.field)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'addBackground':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          await addBackground(doc, message.options)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'attachments':
      respondWith(
        message.id,
        listAttachments(message.docId).then((attachments) => ({ attachments }))
      )
      break
    case 'attachment':
      respondWith(
        message.id,
        getAttachment(message.docId, message.index).then((bytes) => ({ bytes }))
      )
      break
    case 'editAttachments':
      respondWith(
        message.id,
        editAttachments(message.source, message.change).then((data) => ({ data }))
      )
      break
    case 'editImages':
      respondWith(message.id, editImages(message.source, message.edits))
      break
    case 'addImage':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          await addPicture(doc, message.image)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'search':
      respondWith(message.id, searchDocument(message))
      break
    case 'close':
      respondWith(message.id, closeDocument(message.docId).then(() => null))
      break
    case 'transform':
      respondWith(message.id, transformDocument(message.source, message.operations).then((data) => ({ data })))
      break
    case 'extract':
      respondWith(message.id, extractGroups(message.source, message.groups).then((files) => ({ files })))
      break
    case 'merge':
      respondWith(message.id, mergeDocuments(message.sources).then((data) => ({ data })))
      break
    case 'protect':
      respondWith(message.id, protectDocument(message.source, message.request).then((data) => ({ data })))
      break
    case 'unlockOwner':
      respondWith(message.id, unlockOwner(message.docId, message.ownerPassword).then((security) => ({ security })))
      break
    case 'redact':
      respondWith(message.id, applyRedactions(message.source, message.options))
      break
    case 'addSignatureField':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          addSignatureFieldTo(doc, message.page, message.area, message.name)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'editOutline':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          editOutline(doc, message.edit)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'stampText':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          await stampText(doc, message.options)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'turnFieldText':
      respondWith(
        message.id,
        loadForClean(message.source).then(async ({ doc }) => {
          turnFieldText(doc, message.page, message.name)
          return { data: await saveCleaned(doc) }
        })
      )
      break
    case 'pdfaCheck':
      respondWith(message.id, pdfaCheck(message.source).then((pdfa) => ({ pdfa })))
      break
    case 'pdfaConvert':
      respondWith(message.id, pdfaConvert(message.source, message.profile))
      break
    case 'words':
      respondWith(message.id, readDocumentWords(message.docId).then((words) => ({ words })))
      break
    case 'editText':
      respondWith(message.id, editText(message.source, message.edits))
      break
    case 'export':
      respondWith(message.id, exportDocument(message.docId, message.options))
      break
    case 'compress':
      respondWith(message.id, compressDocument(message.source, message.options))
      break
    case 'addText':
      respondWith(message.id, addText(message.source, message.pages))
      break
    case 'imagesToPdf':
      respondWith(message.id, buildImagesPdf(message.images, message.options).then((data) => ({ data })))
      break
    case 'inspectHidden':
      respondWith(message.id, inspectHidden(message.source).then((inspection) => ({ inspection })))
      break
    case 'signatureFields':
      respondWith(
        message.id,
        loadForClean(message.source).then(({ doc }) => readSignatureFields(doc))
      )
      break
    case 'removeHidden':
      respondWith(message.id, removeHidden(message.source, message.options))
      break
    case 'annotations':
    case 'widgets':
    case 'outline':
    case 'createAnnotation':
    case 'updateAnnotation':
    case 'removeAnnotation':
    case 'setFormValue':
    case 'save':
      respondWith(message.id, editing(message))
      break
    case 'cancel': {
      const index = renderQueue.findIndex((request) => request.id === message.id)
      if (index >= 0) renderQueue.splice(index, 1)
      // A running search checks this set between pages.
      cancelledIds.add(message.id)
      setTimeout(() => cancelledIds.delete(message.id), 10_000)
      break
    }
  }
}
