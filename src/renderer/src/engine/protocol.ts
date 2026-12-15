import type {
  AnnotationCreateContext,
  FormFieldValue,
  PdfAnnotationObject,
  PdfWidgetAnnoObject
} from '@embedpdf/models'
import type { SignatureHint } from '@shared/ipc'
import type {
  CleanReport,
  CompressOptions,
  ExportOptions,
  DocumentWords,
  PdfAReport,
  TextEdit,
  ExportReport,
  CompressReport,
  ImagePage,
  ImagesToPdfOptions,
  TextLayerPage,
  HiddenInspection,
  SignatureLook,
  HiddenOptions,
  MergeSource,
  OpenResult,
  OutlineEdit,
  OutlineItem,
  PageOperation,
  PdfErrorCode,
  PdfSource,
  ProtectRequest,
  RedactOptions,
  SearchResult,
  SecurityInfo,
  PixelRegion, LiveFill,
  TextLine, TextBlock, StampTextOptions, ImageEdit, ObjectEdit, PageObject, NewImage, PageRect, PageLink, NewLink, NewButton, NewFormField, FormFieldRef, PageShape, PageImage, AttachmentInfo, AttachmentChange, BackgroundOptions } from './types'

export type WorkerRequest =
  | { id: number; type: 'open'; data: ArrayBuffer; password: string }
  | { id: number; type: 'render'; docId: number; pageIndex: number; width: number; priority: number; region?: PixelRegion }
  | { id: number; type: 'fillLive'; docId: number; fill: LiveFill }
  | { id: number; type: 'editImagesLive'; docId: number; edits: ImageEdit[] }
  | { id: number; type: 'dropObjects'; docId: number; page: number; count: number }
  | { id: number; type: 'text'; docId: number; pageIndex: number }
  | { id: number; type: 'blocks'; docId: number; pageIndex: number }
  | { id: number; type: 'artifactPages'; docId: number; artifactId: string }
  | { id: number; type: 'pageImages'; docId: number; pageIndex: number }
  | { id: number; type: 'pageObjects'; docId: number; pageIndex: number }
  | { id: number; type: 'editObjects'; source: PdfSource; edits: ObjectEdit[] }
  | { id: number; type: 'pageLinks'; docId: number; pageIndex: number }
  | { id: number; type: 'addLink'; source: PdfSource; link: NewLink }
  | { id: number; type: 'removeLink'; source: PdfSource; page: number; rect: PageRect }
  | { id: number; type: 'addButton'; source: PdfSource; button: NewButton }
  | { id: number; type: 'attachments'; docId: number }
  | { id: number; type: 'attachment'; docId: number; index: number }
  | { id: number; type: 'editAttachments'; source: PdfSource; change: AttachmentChange }
  | { id: number; type: 'addBackground'; source: PdfSource; options: BackgroundOptions }
  | { id: number; type: 'editImages'; source: PdfSource; edits: ImageEdit[] }
  | { id: number; type: 'addImage'; source: PdfSource; image: NewImage }
  | { id: number; type: 'search'; docId: number; query: string; matchCase: boolean; limit: number }
  | { id: number; type: 'annotations'; docId: number; pageIndex: number }
  | { id: number; type: 'widgets'; docId: number; pageIndex: number }
  | { id: number; type: 'outline'; docId: number }
  | {
      id: number
      type: 'createAnnotation'
      docId: number
      pageIndex: number
      annotation: PdfAnnotationObject
      context?: AnnotationCreateContext<never>
    }
  | { id: number; type: 'updateAnnotation'; docId: number; pageIndex: number; annotation: PdfAnnotationObject }
  | { id: number; type: 'removeAnnotation'; docId: number; pageIndex: number; annotation: PdfAnnotationObject }
  | {
      id: number
      type: 'setFormValue'
      docId: number
      pageIndex: number
      widget: PdfWidgetAnnoObject
      value: FormFieldValue
    }
  | { id: number; type: 'save'; docId: number }
  | { id: number; type: 'transform'; source: PdfSource; operations: PageOperation[] }
  | { id: number; type: 'extract'; source: PdfSource; groups: number[][] }
  | { id: number; type: 'merge'; sources: MergeSource[] }
  | { id: number; type: 'protect'; source: PdfSource; request: ProtectRequest }
  | { id: number; type: 'unlockOwner'; docId: number; ownerPassword: string }
  | { id: number; type: 'redact'; source: PdfSource; options: RedactOptions }
  | { id: number; type: 'inspectHidden'; source: PdfSource }
  | { id: number; type: 'signatureFields'; source: PdfSource }
  | { id: number; type: 'removeHidden'; source: PdfSource; options: HiddenOptions }
  | { id: number; type: 'compress'; source: PdfSource; options: CompressOptions }
  | { id: number; type: 'export'; docId: number; options: ExportOptions }
  | { id: number; type: 'editText'; source: PdfSource; edits: TextEdit[] }
  | { id: number; type: 'addFormField'; source: PdfSource; field: NewFormField }
  | { id: number; type: 'addShapes'; source: PdfSource; page: number; shapes: PageShape[] }
  | { id: number; type: 'removeFormFields'; source: PdfSource; fields: FormFieldRef[] }
  | { id: number; type: 'addSignatureField'; source: PdfSource; page: number; area: { x: number; y: number; width: number; height: number }; name: string }
  | { id: number; type: 'editOutline'; source: PdfSource; edit: OutlineEdit }
  | { id: number; type: 'stampText'; source: PdfSource; options: StampTextOptions }
  | { id: number; type: 'turnFieldText'; source: PdfSource; page: number; name: string }
  | { id: number; type: 'pdfaCheck'; source: PdfSource }
  | { id: number; type: 'pdfaConvert'; source: PdfSource; profile: ArrayBuffer }
  | { id: number; type: 'words'; docId: number }
  | { id: number; type: 'addText'; source: PdfSource; pages: TextLayerPage[] }
  | { id: number; type: 'imagesToPdf'; images: ImagePage[]; options: ImagesToPdfOptions }
  | { id: number; type: 'close'; docId: number }
  | { type: 'cancel'; id: number }

export type WorkerResult =
  | OpenResult
  | { bitmap: ImageBitmap }
  | { lines: TextLine[] }
  | { blocks: TextBlock[] }
  | { pages: number[] }
  | { rects: PageRect[] }
  | { images: PageImage[] }
  | { objects: PageObject[] }
  | { links: PageLink[] }
  | { attachments: AttachmentInfo[] }
  | { bytes: Uint8Array }
  | SearchResult
  | { annotations: PdfAnnotationObject[] }
  | { widgets: PdfWidgetAnnoObject[] }
  | { outline: OutlineItem[] }
  | { annotationId: string }
  | { page: number; added: number }
  | { edited: number; notes: string[] }
  | { ok: boolean }
  | { data: ArrayBuffer }
  | { data: ArrayBuffer; report: CleanReport }
  | { data: ArrayBuffer; compression: CompressReport }
  | { data: ArrayBuffer; exported: ExportReport }
  | { data: ArrayBuffer; edited: number; notes: string[] }
  | { pdfa: PdfAReport }
  | { data: ArrayBuffer; changes: string[]; pdfa: PdfAReport }
  | { words: DocumentWords }
  | { data: ArrayBuffer; placed: number; protectionRemoved: boolean }
  | { files: ArrayBuffer[] }
  | { security: SecurityInfo }
  | { inspection: HiddenInspection }
  | { looks: SignatureLook[]; hints: SignatureHint[] }
  | null

export type WorkerResponse =
  | { id: number; ok: true; result: WorkerResult }
  | { id: number; ok: false; error: { code: PdfErrorCode; message: string } }
