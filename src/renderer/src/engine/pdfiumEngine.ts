import type { SignatureHint } from '@shared/ipc'
import type { WorkerRequest, WorkerResponse } from './protocol'
import type { AnnotationCreateContext } from '@embedpdf/models'
import {
  PdfError,
  type CleanReport,
  type CompressOptions,
  type ExportOptions,
  type DocumentWords,
  type PdfAReport,
  type TextBlock,
  type ImageEdit,
  type ObjectEdit,
  type PageObject,
  type NewImage,
  type PageRect,
  type PageLink,
  type NewLink,
  type NewButton,
  type NewFormField,
  type FormFieldRef,
  type PageShape,
  type PixelRegion,
  type LiveFill,
  type PageImage,
  type AttachmentInfo,
  type AttachmentChange,
  type BackgroundOptions,
  type TextEdit,
  type ExportReport,
  type CompressReport,
  type ImagePage,
  type ImagesToPdfOptions,
  type TextLayerPage,
  type FormFieldValue,
  type HiddenInspection,
  type SignatureLook,
  type HiddenOptions,
  type IPdfEngine,
  type MergeSource,
  type PageOperation,
  type PdfSource,
  type PdfAnnotationObject,
  type PdfWidgetAnnoObject,
  type OpenResult,
  type OutlineEdit,
  type StampTextOptions,
  type OutlineItem,
  type ProtectRequest,
  type RedactOptions,
  type RenderJob,
  type SearchJob,
  type SearchResult,
  type SecurityInfo,
  type TextLine
} from './types'

interface Pending {
  resolve: (value: never) => void
  reject: (reason: unknown) => void
}

const abortError = (what: string): DOMException => new DOMException(`${what} cancelled`, 'AbortError')

/** Talks to the PDFium WebAssembly module running in a Web Worker. */
class PdfiumEngine implements IPdfEngine {
  private readonly worker: Worker
  private readonly pending = new Map<number, Pending>()
  private nextId = 1

  constructor() {
    this.worker = new Worker(new URL('./pdfium.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.handle(event.data)
    this.worker.onerror = (event) => {
      const error = new PdfError('init', `Folio’s PDF engine stopped unexpectedly. Reopen the document and try again. (${event.message})`)
      for (const entry of this.pending.values()) entry.reject(error)
      this.pending.clear()
    }
  }

  private handle(message: WorkerResponse): void {
    const entry = this.pending.get(message.id)
    if (!entry) return
    this.pending.delete(message.id)
    if (message.ok) {
      entry.resolve(message.result as never)
    } else {
      entry.reject(new PdfError(message.error.code, message.error.message))
    }
  }

  private request<T>(
    build: (id: number) => WorkerRequest,
    transfer: Transferable[] = []
  ): { id: number; promise: Promise<T>; cancel: (what: string) => void } {
    const id = this.nextId++
    const promise = new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: never) => void, reject })
    })
    this.worker.postMessage(build(id), transfer)
    return {
      id,
      promise,
      cancel: (what) => {
        const entry = this.pending.get(id)
        if (!entry) return
        this.pending.delete(id)
        entry.reject(abortError(what))
        this.worker.postMessage({ type: 'cancel', id } satisfies WorkerRequest)
      }
    }
  }

  open(data: ArrayBuffer, password = ''): Promise<OpenResult> {
    return this.request<OpenResult>((id) => ({ id, type: 'open', data, password }), [data]).promise
  }

  renderPage(docId: number, pageIndex: number, widthPx: number, priority = 0): RenderJob {
    const job = this.request<{ bitmap: ImageBitmap }>((id) => ({
      id,
      type: 'render',
      docId,
      pageIndex,
      width: widthPx,
      priority
    }))
    return {
      promise: job.promise.then((result) => result.bitmap),
      cancel: () => job.cancel('Render')
    }
  }

  renderRegion(docId: number, pageIndex: number, widthPx: number, region: PixelRegion, priority = -1): RenderJob {
    const job = this.request<{ bitmap: ImageBitmap }>((id) => ({ id, type: 'render', docId, pageIndex, width: widthPx, priority, region }))
    return {
      promise: job.promise.then((result) => result.bitmap),
      cancel: () => job.cancel('Render')
    }
  }

  fillLive(docId: number, fill: LiveFill): Promise<{ page: number; added: number }> {
    return this.request<{ page: number; added: number }>((id) => ({ id, type: 'fillLive', docId, fill })).promise
  }

  editImagesLive(docId: number, edits: ImageEdit[]): Promise<{ edited: number; notes: string[] }> {
    return this.request<{ edited: number; notes: string[] }>((id) => ({ id, type: 'editImagesLive', docId, edits })).promise
  }

  async dropLastObjects(docId: number, page: number, count: number): Promise<void> {
    await this.request<null>((id) => ({ id, type: 'dropObjects', docId, page, count })).promise
  }

  async getPageText(docId: number, pageIndex: number): Promise<TextLine[]> {
    const { lines } = await this.request<{ lines: TextLine[] }>((id) => ({
      id,
      type: 'text',
      docId,
      pageIndex
    })).promise
    return lines
  }

  async getTextBlocks(docId: number, pageIndex: number): Promise<TextBlock[]> {
    const { blocks } = await this.request<{ blocks: TextBlock[] }>((id) => ({ id, type: 'blocks', docId, pageIndex })).promise
    return blocks
  }

  async findArtifactPages(docId: number, id: string): Promise<number[]> {
    const { pages } = await this.request<{ pages: number[] }>((requestId) => ({ id: requestId, type: 'artifactPages', docId, artifactId: id })).promise
    return pages
  }

  async getPageImages(docId: number, pageIndex: number): Promise<PageImage[]> {
    const { images } = await this.request<{ images: PageImage[] }>((id) => ({ id, type: 'pageImages', docId, pageIndex })).promise
    return images
  }

  async getPageLinks(docId: number, pageIndex: number): Promise<PageLink[]> {
    const { links } = await this.request<{ links: PageLink[] }>((id) => ({ id, type: 'pageLinks', docId, pageIndex })).promise
    return links
  }

  private async rebuilt(source: PdfSource, make: (id: number, copied: PdfSource) => WorkerRequest): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>((id) => make(id, copied), [copied.data]).promise
    return data
  }

  addLink(source: PdfSource, link: NewLink): Promise<ArrayBuffer> {
    return this.rebuilt(source, (id, copied) => ({ id, type: 'addLink', source: copied, link }))
  }

  removeLink(source: PdfSource, page: number, rect: PageRect): Promise<ArrayBuffer> {
    return this.rebuilt(source, (id, copied) => ({ id, type: 'removeLink', source: copied, page, rect }))
  }

  addButton(source: PdfSource, button: NewButton): Promise<ArrayBuffer> {
    return this.rebuilt(source, (id, copied) => ({ id, type: 'addButton', source: copied, button }))
  }

  async listAttachments(docId: number): Promise<AttachmentInfo[]> {
    const { attachments } = await this.request<{ attachments: AttachmentInfo[] }>((id) => ({ id, type: 'attachments', docId })).promise
    return attachments
  }

  async getAttachment(docId: number, index: number): Promise<Uint8Array> {
    const { bytes } = await this.request<{ bytes: Uint8Array }>((id) => ({ id, type: 'attachment', docId, index })).promise
    return bytes
  }

  editAttachments(source: PdfSource, change: AttachmentChange): Promise<ArrayBuffer> {
    return this.rebuilt(source, (id, copied) => ({ id, type: 'editAttachments', source: copied, change }))
  }

  addBackground(source: PdfSource, options: BackgroundOptions): Promise<ArrayBuffer> {
    return this.rebuilt(source, (id, copied) => ({ id, type: 'addBackground', source: copied, options }))
  }

  async getPageObjects(docId: number, pageIndex: number): Promise<PageObject[]> {
    const { objects } = await this.request<{ objects: PageObject[] }>((id) => ({ id, type: 'pageObjects', docId, pageIndex })).promise
    return objects
  }

  async editObjects(source: PdfSource, edits: ObjectEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }> {
    const copied = this.copy(source)
    return this.request<{ data: ArrayBuffer; edited: number; notes: string[] }>(
      (id) => ({ id, type: 'editObjects', source: copied, edits }),
      [copied.data]
    ).promise
  }

  async editImages(source: PdfSource, edits: ImageEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }> {
    const copied = this.copy(source)
    return this.request<{ data: ArrayBuffer; edited: number; notes: string[] }>(
      (id) => ({ id, type: 'editImages', source: copied, edits }),
      [copied.data]
    ).promise
  }

  async addImage(source: PdfSource, image: NewImage): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>((id) => ({ id, type: 'addImage', source: copied, image }), [copied.data]).promise
    return data
  }

  search(docId: number, query: string, matchCase: boolean, limit = 5000): SearchJob {
    const job = this.request<SearchResult>((id) => ({
      id,
      type: 'search',
      docId,
      query,
      matchCase,
      limit
    }))
    return { promise: job.promise, cancel: () => job.cancel('Search') }
  }

  async getAnnotations(docId: number, pageIndex: number): Promise<PdfAnnotationObject[]> {
    const { annotations } = await this.request<{ annotations: PdfAnnotationObject[] }>((id) => ({
      id,
      type: 'annotations',
      docId,
      pageIndex
    })).promise
    return annotations
  }

  async getOutline(docId: number): Promise<OutlineItem[]> {
    const { outline } = await this.request<{ outline: OutlineItem[] }>((id) => ({ id, type: 'outline', docId })).promise
    return outline
  }

  async getWidgets(docId: number, pageIndex: number): Promise<PdfWidgetAnnoObject[]> {
    const { widgets } = await this.request<{ widgets: PdfWidgetAnnoObject[] }>((id) => ({
      id,
      type: 'widgets',
      docId,
      pageIndex
    })).promise
    return widgets
  }

  async createAnnotation(
    docId: number,
    pageIndex: number,
    annotation: PdfAnnotationObject,
    context?: AnnotationCreateContext<never>
  ): Promise<string> {
    const { annotationId } = await this.request<{ annotationId: string }>((id) => ({
      id,
      type: 'createAnnotation',
      docId,
      pageIndex,
      annotation,
      context
    })).promise
    return annotationId
  }

  async updateAnnotation(docId: number, pageIndex: number, annotation: PdfAnnotationObject): Promise<boolean> {
    const { ok } = await this.request<{ ok: boolean }>((id) => ({
      id,
      type: 'updateAnnotation',
      docId,
      pageIndex,
      annotation
    })).promise
    return ok
  }

  async removeAnnotation(docId: number, pageIndex: number, annotation: PdfAnnotationObject): Promise<boolean> {
    const { ok } = await this.request<{ ok: boolean }>((id) => ({
      id,
      type: 'removeAnnotation',
      docId,
      pageIndex,
      annotation
    })).promise
    return ok
  }

  async setFormFieldValue(
    docId: number,
    pageIndex: number,
    widget: PdfWidgetAnnoObject,
    value: FormFieldValue
  ): Promise<boolean> {
    const { ok } = await this.request<{ ok: boolean }>((id) => ({
      id,
      type: 'setFormValue',
      docId,
      pageIndex,
      widget,
      value
    })).promise
    return ok
  }

  async save(docId: number): Promise<ArrayBuffer> {
    const { data } = await this.request<{ data: ArrayBuffer }>((id) => ({ id, type: 'save', docId })).promise
    return data
  }

  /** The worker takes ownership of the buffers it is sent, so each call hands over copies. */
  private copy(source: PdfSource): PdfSource {
    return { data: source.data.slice(0), password: source.password }
  }

  async transform(source: PdfSource, operations: PageOperation[]): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    // Pages imported from another file travel with their own copy of that file.
    const ops = operations.map((op) => (op.type === 'insertPages' ? { ...op, source: this.copy(op.source) } : op))
    const transfer = [copied.data, ...ops.flatMap((op) => (op.type === 'insertPages' ? [op.source.data] : []))]
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'transform', source: copied, operations: ops }),
      transfer
    ).promise
    return data
  }

  async extract(source: PdfSource, groups: number[][]): Promise<ArrayBuffer[]> {
    const copied = this.copy(source)
    const { files } = await this.request<{ files: ArrayBuffer[] }>(
      (id) => ({ id, type: 'extract', source: copied, groups }),
      [copied.data]
    ).promise
    return files
  }

  async merge(sources: MergeSource[]): Promise<ArrayBuffer> {
    const copied = sources.map((source) => ({ ...source, data: source.data.slice(0) }))
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'merge', sources: copied }),
      copied.map((s) => s.data)
    ).promise
    return data
  }

  async protect(source: PdfSource, request: ProtectRequest): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'protect', source: copied, request }),
      [copied.data]
    ).promise
    return data
  }

  async unlockOwner(docId: number, ownerPassword: string): Promise<SecurityInfo> {
    const { security } = await this.request<{ security: SecurityInfo }>((id) => ({
      id,
      type: 'unlockOwner',
      docId,
      ownerPassword
    })).promise
    return security
  }

  async applyRedactions(source: PdfSource, options: RedactOptions): Promise<{ data: ArrayBuffer; report: CleanReport }> {
    const copied = this.copy(source)
    return this.request<{ data: ArrayBuffer; report: CleanReport }>(
      (id) => ({ id, type: 'redact', source: copied, options }),
      [copied.data]
    ).promise
  }

  async inspectHidden(source: PdfSource): Promise<HiddenInspection> {
    const copied = this.copy(source)
    const { inspection } = await this.request<{ inspection: HiddenInspection }>(
      (id) => ({ id, type: 'inspectHidden', source: copied }),
      [copied.data]
    ).promise
    return inspection
  }

  async signatureFields(source: PdfSource): Promise<{ looks: SignatureLook[]; hints: SignatureHint[] }> {
    const copied = this.copy(source)
    return this.request<{ looks: SignatureLook[]; hints: SignatureHint[] }>(
      (id) => ({ id, type: 'signatureFields', source: copied }),
      [copied.data]
    ).promise
  }

  async removeHidden(source: PdfSource, options: HiddenOptions): Promise<{ data: ArrayBuffer; report: CleanReport }> {
    const copied = this.copy(source)
    return this.request<{ data: ArrayBuffer; report: CleanReport }>(
      (id) => ({ id, type: 'removeHidden', source: copied, options }),
      [copied.data]
    ).promise
  }

  async addFormField(source: PdfSource, field: NewFormField): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>((id) => ({ id, type: 'addFormField', source: copied, field }), [copied.data]).promise
    return data
  }

  async addShapes(source: PdfSource, page: number, shapes: PageShape[]): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>((id) => ({ id, type: 'addShapes', source: copied, page, shapes }), [copied.data]).promise
    return data
  }

  async removeFormFields(source: PdfSource, fields: FormFieldRef[]): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>((id) => ({ id, type: 'removeFormFields', source: copied, fields }), [copied.data]).promise
    return data
  }

  async addSignatureField(
    source: PdfSource,
    page: number,
    area: { x: number; y: number; width: number; height: number },
    name: string
  ): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'addSignatureField', source: copied, page, area, name }),
      [copied.data]
    ).promise
    return data
  }

  async editOutline(source: PdfSource, edit: OutlineEdit): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'editOutline', source: copied, edit }),
      [copied.data]
    ).promise
    return data
  }

  async stampText(source: PdfSource, options: StampTextOptions): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'stampText', source: copied, options }),
      [copied.data]
    ).promise
    return data
  }

  async turnFieldText(source: PdfSource, page: number, name: string): Promise<ArrayBuffer> {
    const copied = this.copy(source)
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'turnFieldText', source: copied, page, name }),
      [copied.data]
    ).promise
    return data
  }

  async checkPdfA(source: PdfSource): Promise<PdfAReport> {
    const copied = this.copy(source)
    const { pdfa } = await this.request<{ pdfa: PdfAReport }>((id) => ({ id, type: 'pdfaCheck', source: copied }), [copied.data]).promise
    return pdfa
  }

  async convertToPdfA(source: PdfSource, profile: ArrayBuffer): Promise<{ data: ArrayBuffer; changes: string[]; report: PdfAReport }> {
    const copied = this.copy(source)
    const copiedProfile = profile.slice(0)
    const { data, changes, pdfa } = await this.request<{ data: ArrayBuffer; changes: string[]; pdfa: PdfAReport }>(
      (id) => ({ id, type: 'pdfaConvert', source: copied, profile: copiedProfile }),
      [copied.data, copiedProfile]
    ).promise
    return { data, changes, report: pdfa }
  }

  async readWords(docId: number): Promise<DocumentWords> {
    const { words } = await this.request<{ words: DocumentWords }>((id) => ({ id, type: 'words', docId })).promise
    return words
  }

  async editText(source: PdfSource, edits: TextEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }> {
    const copied = this.copy(source)
    return this.request<{ data: ArrayBuffer; edited: number; notes: string[] }>(
      (id) => ({ id, type: 'editText', source: copied, edits }),
      [copied.data]
    ).promise
  }

  async exportDocument(docId: number, options: ExportOptions): Promise<{ data: ArrayBuffer; report: ExportReport }> {
    const { data, exported } = await this.request<{ data: ArrayBuffer; exported: ExportReport }>((id) => ({
      id,
      type: 'export',
      docId,
      options
    })).promise
    return { data, report: exported }
  }

  async compress(source: PdfSource, options: CompressOptions): Promise<{ data: ArrayBuffer; report: CompressReport }> {
    const copied = this.copy(source)
    const { data, compression } = await this.request<{ data: ArrayBuffer; compression: CompressReport }>(
      (id) => ({ id, type: 'compress', source: copied, options }),
      [copied.data]
    ).promise
    return { data, report: compression }
  }

  async addTextLayer(
    source: PdfSource,
    pages: TextLayerPage[]
  ): Promise<{ data: ArrayBuffer; placed: number; protectionRemoved: boolean }> {
    const copied = this.copy(source)
    return this.request<{ data: ArrayBuffer; placed: number; protectionRemoved: boolean }>(
      (id) => ({ id, type: 'addText', source: copied, pages }),
      [copied.data]
    ).promise
  }

  async imagesToPdf(images: ImagePage[], options: ImagesToPdfOptions): Promise<ArrayBuffer> {
    const copied = images.map((image) => ({ ...image, data: image.data.slice(0) }))
    const { data } = await this.request<{ data: ArrayBuffer }>(
      (id) => ({ id, type: 'imagesToPdf', images: copied, options }),
      copied.map((image) => image.data)
    ).promise
    return data
  }

  async close(docId: number): Promise<void> {
    await this.request<null>((id) => ({ id, type: 'close', docId })).promise
  }
}

let engine: IPdfEngine | null = null

export function getEngine(): IPdfEngine {
  engine ??= new PdfiumEngine()
  return engine
}
