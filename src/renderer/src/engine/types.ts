import type { SignatureHint } from '@shared/ipc'
import type { PageDimensions } from '@shared/pageSizes'
import type {
  AnnotationCreateContext,
  FormFieldValue,
  PdfAnnotationObject,
  PdfWidgetAnnoObject
} from '@embedpdf/models'

export type { FormFieldValue, PdfAnnotationObject, PdfWidgetAnnoObject }

/** Page size in PDF points (1/72 inch), after page rotation. */
export interface PageSize {
  width: number
  height: number
}

/** Document information fields that were present in the file. */
export type DocumentMeta = Partial<
  Record<'Title' | 'Author' | 'Subject' | 'Keywords' | 'Creator' | 'Producer' | 'CreationDate' | 'ModDate', string>
>

/** What protects a document: whether it is encrypted and which actions its permissions allow. */
export interface SecurityInfo {
  encrypted: boolean
  /** True when the file was opened with the owner password (or has no owner restrictions to enforce). */
  ownerUnlocked: boolean
  /** The permission flags of the file (ISO 32000 table 22). Meaningless when it is not encrypted. */
  permissions: number
}

export interface OpenResult {
  /** Engine-side handle for the document. */
  docId: number
  pageCount: number
  pages: PageSize[]
  meta: DocumentMeta
  /** Per page: true when the page has a /Rotate. Annotation and field rects are still given in displayed space (the engine maps them). */
  rotated: boolean[]
  security: SecurityInfo
}

/** Rectangle in points, measured from the top-left of the displayed page. */
export interface PageRect {
  x: number
  y: number
  width: number
  height: number
}

/** One line of page text with the box it occupies. */
export interface TextLine extends PageRect {
  text: string
}

export interface SearchMatch {
  page: number
  /** A match can span several rects when it wraps onto another line. */
  rects: PageRect[]
}

export interface SearchResult {
  matches: SearchMatch[]
  /** True when the match limit was reached before the document ended. */
  truncated: boolean
}

export type PdfErrorCode =
  | 'password-required'
  | 'wrong-password'
  | 'invalid'
  | 'too-large'
  | 'owner-password-required'
  | 'wrong-owner-password'
  | 'nothing-to-do'
  | 'render'
  | 'init'
  | 'unknown'

export class PdfError extends Error {
  constructor(
    readonly code: PdfErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'PdfError'
  }
}

/** A change to the page structure of a document. Page numbers are zero-based. */
export type PageOperation =
  | { type: 'delete'; pages: number[] }
  /** Turn pages clockwise by this many quarter turns. */
  | { type: 'rotate'; pages: number[]; quarterTurns: 1 | 2 | 3 }
  /** Move pages, keeping their order, so the first lands at index `to` of the finished document. */
  | { type: 'move'; pages: number[]; to: number }
  | { type: 'insertBlank'; at: number; count: number; width: number; height: number }
  | { type: 'insertPages'; at: number; source: PdfSource; pages: number[] }

/** PDF bytes with the password needed to open them ('' if none). */
export interface PdfSource {
  data: ArrayBuffer
  password: string
}

export interface MergeSource extends PdfSource {
  /** Pages to take, in order. Omit for every page. */
  pages?: number[]
}

/** Setting or removing the passwords of a document. AES-256 is used for new protection. */
export type ProtectRequest =
  | {
      mode: 'set'
      /** Needed to open the file; '' leaves it openable by anyone (permissions still apply). */
      userPassword: string
      /** Needed to change permissions or remove protection. Required. */
      ownerPassword: string
      /** PdfPermissionFlag bits that stay allowed. */
      permissions: number
      /** Needed when the file is already protected and was not opened with its owner password. */
      currentOwnerPassword?: string
    }
  | { mode: 'remove'; currentOwnerPassword?: string }

/** The kinds of hidden information that can be taken out of a document. */
export interface HiddenOptions {
  /** Document information fields and XMP metadata. */
  metadata: boolean
  attachments: boolean
  /** Comments and markup annotations (form fields and links stay). */
  comments: boolean
  scripts: boolean
  /** Thumbnails and private application data. */
  appData: boolean
  bookmarks: boolean
}

/**
 * How a signature field's appearance is laid out: its box, the text that stays (`lines`) and the two parts a
 * reader redraws for what it finds, the validity mark and the status label. Numbers are in the box's own
 * space, in points with y up, as `box` gives it.
 */
export interface SignatureLook {
  fieldObjectId: number | null
  fieldName: string
  box: [number, number, number, number]
  lines: { x: number; y: number; size: number; text: string }[]
  mark: { x: number; y: number; width: number; height: number }
  label: { x: number; y: number; size: number }
}

/** How much of each kind of hidden information a file holds. */
export interface HiddenInspection {
  infoFields: number
  xmp: number
  attachments: number
  comments: number
  scripts: number
  appData: number
  bookmarks: number
}

export interface RedactOptions {
  /** Also take out hidden information, using these choices. */
  hidden?: HiddenOptions
}

/** What a redaction or clean-up did, in words the user can read. */
export interface CleanReport {
  /** Marks applied (0 for a clean-up on its own). */
  marks: number
  pages: number
  /** Comments, links and fields that lay under a mark and were removed with it. */
  removedAnnotations: number
  /** Vector shapes removed because they lay (mostly) under a mark. */
  removedGraphics: number
  /** Hidden information removed, one line per kind. */
  removed: string[]
  /** True when the file had a password and the result has none. */
  protectionRemoved: boolean
  /** Things the user should know did not happen. */
  warnings: string[]
}

/** How hard to squeeze a file. `null` leaves that part of it alone. */
export interface CompressOptions {
  /** Scale images down so their longer side is at most this many pixels. */
  maxImageSide: number | null
  /** Re-encode photographs as JPEG at this quality (0 to 1). */
  jpegQuality: number | null
  /** Deflate streams that were stored uncompressed. */
  deflateStreams: boolean
  /** Also remove these kinds of hidden information. */
  hidden?: HiddenOptions
}

export interface CompressReport {
  /** Size of the file that went in and of the one that came out, in bytes. */
  before: number
  after: number
  imagesSeen: number
  imagesChanged: number
  streamsCompressed: number
  /** Objects dropped because nothing referred to them. */
  unusedRemoved: number
  /** Hidden information removed, one line per kind. */
  removed: string[]
  protectionRemoved: boolean
}

/** A recognised word, in displayed points from the top-left of its page. */
export interface TextBox {
  text: string
  x: number
  y: number
  width: number
  height: number
}

export interface TextLayerPage {
  page: number
  words: TextBox[]
}

/** A JPEG that becomes a page. `dpi` is its resolution, used when the page takes the image's size. */
export interface ImagePage {
  data: ArrayBuffer
  width: number
  height: number
  dpi: number
}

export interface ImagesToPdfOptions {
  /** A page size in points, or `image` to give each page its picture's size. */
  pageSize: PageDimensions | 'image'
}

/** How a link shows on the page: an underline along its bottom edge or a box around it, in a colour (0xRRGGBB). No style is an invisible link. */
export interface LinkStyle {
  kind: 'underline' | 'box'
  color: number
}

/** A link on a page: its box and where it goes (a web address, or a page, zero-based), and how it is drawn. */
export interface PageLink {
  rect: PageRect
  url?: string
  page?: number
  style?: LinkStyle
}

/** A link to add: over `rect`, to a web address or to a page. */
export interface NewLink {
  page: number
  rect: PageRect
  url?: string
  targetPage?: number
  style?: LinkStyle
}

/** A push button to add: a form field with a caption that opens a web address or goes to a page. */
export interface NewButton extends NewLink {
  caption: string
}

/** A form field of a kind PDFium cannot create: a push button, a date field (a text field that formats and checks a date) or an image field (a button that asks for a picture). */
export interface NewFormField {
  kind: 'button' | 'date' | 'image'
  page: number
  rect: PageRect
  name: string
}

/** A form field (or one button of a radio group) to take out of the document: its name and where it is on its page. */
export interface FormFieldRef {
  page: number
  name: string
  rect: PageRect
}

/** A line or outline to draw on a page: points in displayed points from the top-left, drawn as a stroke and, if `fill`, filled in the same colour. */
export interface PageShape {
  points: { x: number; y: number }[]
  /** Extra disconnected strokes belonging to the same path object (e.g. both arms of a cross mark). */
  subpaths?: { x: number; y: number }[][]
  closed: boolean
  /** 0xRRGGBB. */
  color: number
  width: number
  fill: boolean
}

/** A file attached to the document. */
export interface AttachmentInfo {
  name: string
  size: number
}

export interface AttachmentChange {
  add?: { name: string; data: ArrayBuffer }[]
  /** Positions in the document's list of attachments. */
  remove?: number[]
}

/** A colour or a picture drawn behind the pages' own content. */
export interface BackgroundOptions {
  /** 0 to 1 per channel. */
  color?: [number, number, number]
  image?: { data: ArrayBuffer; format: 'png' | 'jpg' }
  opacity: number
  /** Zero-based pages, or null for all. */
  pages: number[] | null
}

/** A picture on a page to move, resize (`to` is its new box) or delete (`to` is null); `from` is its box now. Displayed points from the top-left. */
export interface ImageEdit {
  page: number
  from: PageRect
  /** The new box (the picture as if level) and, for a picture, how far it is turned (clockwise degrees; left as it is when absent); null deletes it. */
  to: (PageRect & { angle?: number }) | null
}

/** A picture to put on a page: its file bytes (PNG or JPEG) and the box it fills, in displayed points from the top-left. */
export interface NewImage {
  page: number
  rect: PageRect
  data: ArrayBuffer
  format: 'png' | 'jpg'
  /** Marks the picture as something Fill & Sign put there, so it can be selected, moved and resized in normal viewing. */
  tagged?: boolean
}

/** A picture on a page, or a shape that Fill & Sign drew (`shape`); `tagged` ones were put there by Fill & Sign. */
export interface PageImage extends PageRect {
  tagged: boolean
  shape: boolean
  /** Degrees clockwise a picture is turned (0 if level); the box is then the one it fills when level, about the same middle. */
  angle: number
}

export type PageObjectKind = 'path' | 'image' | 'shading' | 'form'

/** A piece of a page that is not text: a shape, line, picture, gradient or group of them. Displayed points from the top-left. */
export interface PageObject extends PageRect {
  /** Its place in the page's own list of objects (stable until the page is rewritten). */
  index: number
  kind: PageObjectKind
  /** Degrees clockwise a picture is turned (0 if level); the box is then the one it fills when level, about the same middle. */
  angle: number
  filled: boolean
  stroked: boolean
  /** 0xRRGGBB, or null when it has none. */
  fill: number | null
  stroke: number | null
  /** The stroke's width on the page, in points. */
  strokeWidth: number
  /** The outline of a shape as polylines (flat x, y pairs), for telling where it can be clicked. Missing for a very detailed shape. */
  outline?: { points: number[]; closed: boolean }[]
  /** Put there by Fill & Sign. */
  tagged: boolean
}

/** What to do to an object: apply an affine map (x' = a·x + c·y + e, y' = b·x + d·y + f, displayed points), take it away, or change its stacking. */
export type ObjectOp =
  | { kind: 'transform'; matrix: [number, number, number, number, number, number] }
  | { kind: 'delete' }
  | { kind: 'order'; how: 'front' | 'forward' | 'backward' | 'back' }

/** `frame` is the object's box as the editor read it, to make sure the right object is changed. */
export interface ObjectEdit {
  page: number
  index: number
  frame: PageRect
  op: ObjectOp
}

/** One line of a text block, in displayed points from the top-left of the page. */
export interface TextBlockLine extends PageRect {
  text: string
  /** The y of the baseline the line's letters sit on. */
  baseline: number
}

/** A stretch of text in one style. */
export interface TextRunInfo {
  text: string
  /** The font's name as the file gives it. */
  fontName: string
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  /** The fill colour as 0xRRGGBB. */
  color: number
  /** Raised (1), lowered (-1) or on the line (0). */
  rise: -1 | 0 | 1
}

/** A bullet or number in front of a paragraph, and where it and the text after it start. */
export interface ListInfo {
  kind: 'bullet' | 'number'
  /** What is written: "•", "1." and so on. */
  marker: TextRunInfo
  /** Where the marker starts, and where the paragraph's text starts (points from the page's left edge; level when the block is turned). */
  markerX: number
  bodyX: number
}

/** One paragraph of a block: its runs, and the marker if it is a list item. */
export interface BlockParagraph {
  runs: TextRunInfo[]
  list?: ListInfo
}

/**
 * A run of text that reads as one piece (a paragraph, a heading, a label, a list item): lines that follow each other, in
 * styles that may differ from word to word. This is what the text editor works on.
 */
export interface TextBlock extends PageRect {
  lines: TextBlockLine[]
  /** The block's paragraphs with their styles; `text` is these, without list markers. */
  paragraphs: BlockParagraph[]
  /** The text, with a line break only where the block's lines are short (a list or an address) rather than wrapped. */
  text: string
  /** The font's name as the file gives it, for example "ABCDEF+Calibri-Bold". */
  fontName: string
  size: number
  bold: boolean
  italic: boolean
  /** The fill colour as 0xRRGGBB. */
  color: number
  align: 'left' | 'center' | 'right'
  /** The distance from one baseline to the next. */
  pitch: number
  /**
   * Degrees clockwise the text is turned (0 for ordinary text). The block's own numbers describe the text as if it were
   * level, with its first line's start (x, first baseline) staying where it is on the page: the displayed position of a
   * point is that start plus the point's offset from it, turned by this angle.
   */
  angle: number
  /** Set for a header, footer, watermark or Bates number this application added (see `PageText`): it belongs to every page that carries it. */
  artifact?: ArtifactInfo
}

/** What marks text as a header, footer, watermark or Bates number added by this application. */
export interface ArtifactInfo {
  id: string
  kind: 'header' | 'footer' | 'watermark' | 'bates'
  /** The text as it was added, with {page}, {pages}, {date} and {bates} still in it. */
  template: string
  position: TextPosition
}

/** The font a laid-out block is written in: one of the 14 standard fonts by name, or the bytes of a TrueType font. */
export type TextFontChoice = { standard: string } | { data: ArrayBuffer }

/** A line of a block's new text: where its baseline starts and how wide it is, in displayed points. */
/** A stretch of a laid-out line in one style: its own font (an index into the edit's font table), size, colour, scale and rise. */
export interface LaidSegment {
  text: string
  /** Where it starts on the page (displayed points). */
  x: number
  width: number
  /** An index into the edit's table of fonts. */
  font: number
  size: number
  color: number
  underline: boolean
  /** Horizontal scale (1 = as the font draws it). */
  hscale: number
  /** Points the baseline is raised for this stretch (negative lowers it). */
  rise: number
}

export interface LaidLine {
  text: string
  x: number
  baseline: number
  width: number
  /** The line in styled stretches. A line without them is one stretch in the edit's own font, size and colour. */
  segments?: LaidSegment[]
}

/** Replaces a text block: the lines it had (to take out), and the lines to put in their place (none deletes it). */
export interface TextEdit {
  page: number
  /** The old lines, in the block's own (level) numbers; see `TextBlock.angle`. */
  remove: PageRect[]
  /** Degrees clockwise the old lines are turned, and the new ones are to be. */
  oldAngle: number
  angle: number
  /** The point the lines are turned about: the first line's start as the old block had it, then as the new block has it. */
  oldPivot: { x: number; y: number }
  pivot: { x: number; y: number }
  artifact?: ArtifactInfo
  lines: LaidLine[]
  /** The fonts the lines' segments use. */
  fonts?: TextFontChoice[]
  font: TextFontChoice
  size: number
  color: number
  underline: boolean
}

export interface PdfAIssue {
  id: string
  /** blocking: stops the conversion. fixed: the conversion corrects it. info: worth knowing, not changed. */
  level: 'blocking' | 'fixed' | 'info'
  message: string
}

export interface PdfAReport {
  issues: PdfAIssue[]
  /** The PDF/A level the file already claims, such as "PDF/A-2b", or null. */
  claimed: string | null
  /** False when something that cannot be fixed here stops the conversion. */
  convertible: boolean
  pages: number
}

/** The words of every page of an open document, for comparing documents. */
export interface DocumentWords {
  pages: { index: number; width: number; height: number; words: { text: string; x: number; y: number; width: number; height: number }[] }[]
}

/** One entry of a document's outline (its bookmarks). `page` is zero-based, or null when the entry goes nowhere inside the file. */
export interface OutlineItem {
  title: string
  page: number | null
  children: OutlineItem[]
}

/** Where on the page a piece of added text sits (in the page as displayed). */
export type TextPosition = 'top-left' | 'top-center' | 'top-right' | 'center' | 'bottom-left' | 'bottom-center' | 'bottom-right'

/**
 * One piece of text added to pages. The text may hold {page}, {pages}, {date} and {bates}, which are filled in
 * for each page.
 */
export interface PageText {
  text: string
  position: TextPosition
  size: number
  /** 0 to 1 each. */
  color: [number, number, number]
  opacity: number
  /** Degrees, counter-clockwise, about the middle of the text. */
  angle: number
  /** Distance from the page edge in points. */
  margin: number
  /** The standard font family (Helvetica when absent), and whether it is bold, italic or underlined. */
  font?: 'Helvetica' | 'Times' | 'Courier'
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

/** Header, footer, watermark and Bates numbering all add text to chosen pages. */
export interface StampTextOptions {
  items: PageText[]
  /** Zero-based pages, or null for all. */
  pages: number[] | null
  /** What {bates} counts from, and how many digits it has. */
  bates?: { start: number; digits: number }
}

/** A change to a document's outline. A path is the position of an entry in the tree: [1, 0] is the first child of the second entry. */
export type OutlineEdit =
  | { kind: 'add'; parent: number[]; title: string; page: number }
  | { kind: 'rename'; path: number[]; title: string }
  | { kind: 'delete'; path: number[] }
  /** Moves an entry one place up (-1) or down (1) among its siblings. */
  | { kind: 'move'; path: number[]; by: -1 | 1 }
  /** Makes an entry the last child of the entry above it. */
  | { kind: 'indent'; path: number[] }
  /** Makes an entry a sibling just after its parent. */
  | { kind: 'outdent'; path: number[] }

export type ExportFormat = 'txt' | 'docx' | 'xlsx' | 'pptx'

export interface ExportOptions {
  format: ExportFormat
  /** Zero-based pages to export, or null for all. */
  pages: number[] | null
  /** PowerPoint only: slides that show each page as a picture, or rebuilt as editable text and pictures. */
  slides?: 'pictures' | 'editable'
  /** Word and editable PowerPoint: carry the page's pictures across. */
  includeImages: boolean
}

export interface ExportReport {
  pages: number
  words: number
  tables: number
  images: number
}

/** A box of a rendered page in pixels from its top-left corner, at the width the page is shown. */
export interface PixelRegion {
  x: number
  y: number
  width: number
  height: number
}

/** Fill & Sign content put straight onto a page of the open document, with no file rebuilt. */
export type LiveFill =
  | { kind: 'shapes'; page: number; shapes: PageShape[] }
  | { kind: 'text'; edits: TextEdit[] }
  | { kind: 'picture'; image: NewImage }

export interface RenderJob {
  promise: Promise<ImageBitmap>
  /** Drops the job if it has not started; rejects `promise` with an AbortError. */
  cancel(): void
}

export interface SearchJob {
  promise: Promise<SearchResult>
  /** Stops the search; rejects `promise` with an AbortError. */
  cancel(): void
}

/**
 * The only interface the UI uses to touch PDF data. A second engine (pdf-lib,
 * QPDF, MuPDF) can be added behind it without changing any component.
 */
export interface IPdfEngine {
  open(data: ArrayBuffer, password?: string): Promise<OpenResult>
  /**
   * Renders a page to a bitmap `widthPx` pixels wide. Lower `priority` numbers
   * run first (0 = visible page, 1 = thumbnail).
   */
  renderPage(docId: number, pageIndex: number, widthPx: number, priority?: number): RenderJob
  /**
   * Renders only `region` of a page that is `widthPx` pixels wide, so a small edit repaints a small area. The page must not be turned
   * (a /Rotate entry); the picture is exactly the pixels a whole-page render would give there.
   */
  renderRegion(docId: number, pageIndex: number, widthPx: number, region: PixelRegion, priority?: number): RenderJob
  /** Puts Fill & Sign content onto a page of the open document itself. Resolves to the page and how many page objects were added. */
  fillLive(docId: number, fill: LiveFill): Promise<{ page: number; added: number }>
  /** Moves, resizes or turns pictures of the open document itself (no file is rebuilt). Rejects when nothing could be changed. */
  editImagesLive(docId: number, edits: ImageEdit[]): Promise<{ edited: number; notes: string[] }>
  /** Takes away the last `count` page objects of a page (what `fillLive` added), for undo. */
  dropLastObjects(docId: number, page: number, count: number): Promise<void>
  /** Text of one page, grouped into lines, for selection and copying. */
  getPageText(docId: number, pageIndex: number): Promise<TextLine[]>
  /** The text of one page as blocks (paragraphs, headings, labels) with their font, size, colour and alignment, for the text editor. */
  getTextBlocks(docId: number, pageIndex: number): Promise<TextBlock[]>
  /** The pages (zero-based) that carry the header, footer, watermark or Bates number with this id. */
  findArtifactPages(docId: number, id: string): Promise<number[]>
  /** The boxes of the pictures on one page, for the editor to select. */
  getPageImages(docId: number, pageIndex: number): Promise<PageImage[]>
  /** Everything on one page that is not text (shapes, lines, pictures), for the editor to select. */
  getPageObjects(docId: number, pageIndex: number): Promise<PageObject[]>
  /** Moves, reshapes, deletes or restacks page objects and returns the new file. */
  editObjects(source: PdfSource, edits: ObjectEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }>
  /** The links on one page, for the viewer to follow and the editor to select. */
  getPageLinks(docId: number, pageIndex: number): Promise<PageLink[]>
  addLink(source: PdfSource, link: NewLink): Promise<ArrayBuffer>
  /** Removes the link whose box is `rect`. */
  removeLink(source: PdfSource, page: number, rect: PageRect): Promise<ArrayBuffer>
  addButton(source: PdfSource, button: NewButton): Promise<ArrayBuffer>
  listAttachments(docId: number): Promise<AttachmentInfo[]>
  /** The bytes of one attached file. */
  getAttachment(docId: number, index: number): Promise<Uint8Array>
  editAttachments(source: PdfSource, change: AttachmentChange): Promise<ArrayBuffer>
  addBackground(source: PdfSource, options: BackgroundOptions): Promise<ArrayBuffer>
  /** Moves, resizes or deletes pictures and returns the new file. */
  editImages(source: PdfSource, edits: ImageEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }>
  /** Adds a picture to a page and returns the new file. */
  addImage(source: PdfSource, image: NewImage): Promise<ArrayBuffer>
  /** Finds every occurrence of `query` in the document. */
  search(docId: number, query: string, matchCase: boolean, limit?: number): SearchJob
  /** Annotations on a page. Coordinates are points from the top-left of the page. */
  getAnnotations(docId: number, pageIndex: number): Promise<PdfAnnotationObject[]>
  /** The document's outline (bookmarks), as a tree. Empty when it has none. */
  getOutline(docId: number): Promise<OutlineItem[]>
  /** Applies a change to the outline of a file and returns the new file. The entries' destinations and actions are kept. */
  editOutline(source: PdfSource, edit: OutlineEdit): Promise<ArrayBuffer>
  stampText(source: PdfSource, options: StampTextOptions): Promise<ArrayBuffer>
  /** Form field widgets on a page. */
  getWidgets(docId: number, pageIndex: number): Promise<PdfWidgetAnnoObject[]>
  /** Adds an annotation and resolves to its id. */
  createAnnotation(
    docId: number,
    pageIndex: number,
    annotation: PdfAnnotationObject,
    context?: AnnotationCreateContext<never>
  ): Promise<string>
  updateAnnotation(docId: number, pageIndex: number, annotation: PdfAnnotationObject): Promise<boolean>
  removeAnnotation(docId: number, pageIndex: number, annotation: PdfAnnotationObject): Promise<boolean>
  setFormFieldValue(
    docId: number,
    pageIndex: number,
    widget: PdfWidgetAnnoObject,
    value: FormFieldValue
  ): Promise<boolean>
  /** The whole document, including edits, as PDF bytes. */
  save(docId: number): Promise<ArrayBuffer>
  /** Applies page changes to PDF bytes and returns the new file. The input is not modified. */
  transform(source: PdfSource, operations: PageOperation[]): Promise<ArrayBuffer>
  /** Builds one new PDF from each group of pages of the source. */
  extract(source: PdfSource, groups: number[][]): Promise<ArrayBuffer[]>
  /** Joins PDFs, in order, into one new file. */
  merge(sources: MergeSource[]): Promise<ArrayBuffer>
  /** Adds, changes or removes the passwords of PDF bytes and returns the new file. */
  protect(source: PdfSource, request: ProtectRequest): Promise<ArrayBuffer>
  /** Unlocks the owner permissions of an open document. Rejects with 'wrong-owner-password'. */
  unlockOwner(docId: number, ownerPassword: string): Promise<SecurityInfo>
  /** Permanently applies the redaction marks in PDF bytes. */
  applyRedactions(source: PdfSource, options: RedactOptions): Promise<{ data: ArrayBuffer; report: CleanReport }>
  /** Finds what hidden information PDF bytes hold. */
  inspectHidden(source: PdfSource): Promise<HiddenInspection>
  /**
   * What the signed fields in PDF bytes say about themselves (read from an unprotected copy, so a protected file works) and how
   * the appearances of those this app knows how to redraw are laid out.
   */
  signatureFields(source: PdfSource): Promise<{ looks: SignatureLook[]; hints: SignatureHint[] }>
  /** Replaces lines of text on pages of PDF bytes. */
  editText(source: PdfSource, edits: TextEdit[]): Promise<{ data: ArrayBuffer; edited: number; notes: string[] }>
  /** Adds an empty signature field to a page of PDF bytes. */
  addFormField(source: PdfSource, field: NewFormField): Promise<ArrayBuffer>
  removeFormFields(source: PdfSource, fields: FormFieldRef[]): Promise<ArrayBuffer>
  addShapes(source: PdfSource, page: number, shapes: PageShape[]): Promise<ArrayBuffer>
  addSignatureField(source: PdfSource, page: number, area: { x: number; y: number; width: number; height: number }, name: string): Promise<ArrayBuffer>
  /** Makes the field `name` on a page with a /Rotate entry turn its text with the page, so what is typed in it reads upright. */
  turnFieldText(source: PdfSource, page: number, name: string): Promise<ArrayBuffer>
  /** What stops PDF bytes being PDF/A-2b, and what a conversion would fix. */
  checkPdfA(source: PdfSource): Promise<PdfAReport>
  /** Makes PDF bytes as PDF/A-2b as can be done without redrawing pages; needs an sRGB profile. */
  convertToPdfA(source: PdfSource, profile: ArrayBuffer): Promise<{ data: ArrayBuffer; changes: string[]; report: PdfAReport }>
  /** Every word of an open document with its place, in reading order per page. */
  readWords(docId: number): Promise<DocumentWords>
  /** Rebuilds the pages of an open document as a Word, Excel or PowerPoint file, or as text. */
  exportDocument(docId: number, options: ExportOptions): Promise<{ data: ArrayBuffer; report: ExportReport }>
  /** Makes PDF bytes smaller. Resolves to the original bytes when nothing got smaller. */
  compress(source: PdfSource, options: CompressOptions): Promise<{ data: ArrayBuffer; report: CompressReport }>
  /** Adds an invisible text layer to pages of PDF bytes. */
  addTextLayer(source: PdfSource, pages: TextLayerPage[]): Promise<{ data: ArrayBuffer; placed: number; protectionRemoved: boolean }>
  /** Builds a new PDF with one page per image. */
  imagesToPdf(images: ImagePage[], options: ImagesToPdfOptions): Promise<ArrayBuffer>
  /** Removes the chosen hidden information from PDF bytes. */
  removeHidden(source: PdfSource, options: HiddenOptions): Promise<{ data: ArrayBuffer; report: CleanReport }>
  close(docId: number): Promise<void>
}
