import type { PageDimensions } from './pageSizes'

export const IPC = {
  openDialog: 'file:open-dialog',
  readFile: 'file:read',
  pendingOpen: 'file:pending-open',
  openFilesEvent: 'file:open-files',
  recentsGet: 'recents:get',
  recentsAdd: 'recents:add',
  recentsRemove: 'recents:remove',
  recentsPin: 'recents:pin',
  recentsClear: 'recents:clear',
  recentsThumbnail: 'recents:thumbnail',
  recentsLocked: 'recents:locked',
  saveFile: 'file:save',
  saveFilesToFolder: 'file:save-to-folder',
  setDirty: 'app:set-dirty',
  closeRequested: 'app:close-requested',
  closeNow: 'app:close-now',
  openImagesDialog: 'file:open-images-dialog',
  chooseAttachments: 'file:choose-attachments',
  ocrLanguages: 'ocr:languages',
  ocrRun: 'ocr:run',
  ocrCancel: 'ocr:cancel',
  ocrProgress: 'ocr:progress',
  scanPage: 'scan:page',
  chooseSources: 'create:choose',
  readSource: 'create:read',
  convertToPdf: 'create:convert',
  converters: 'create:converters',
  convertCancel: 'create:cancel',
  dropSources: 'create:drop',
  testAllowSources: 'create:test-allow',
  pdfToWord: 'export:word',
  exportFile: 'export:file',
  exportFolder: 'export:folder',
  signCreateCertificate: 'sign:create-certificate',
  signChooseCertificate: 'sign:choose-certificate',
  signInspectCertificate: 'sign:inspect-certificate',
  signSign: 'sign:sign',
  signVerify: 'sign:verify',
  signTestAllow: 'sign:test-allow',
  trustList: 'trust:list',
  trustAdd: 'trust:add',
  trustImportFiles: 'trust:import-files',
  trustImportAcrobat: 'trust:import-acrobat',
  trustRemove: 'trust:remove',
  trustSetOnline: 'trust:set-online',
  pdfaProfile: 'pdfa:profile',
  appearanceGet: 'appearance:get',
  appearanceSetTheme: 'appearance:set-theme',
  appearanceSetAccent: 'appearance:set-accent',
  appearanceChanged: 'appearance:changed',
  appQuit: 'app:quit',
  windowFullScreen: 'window:full-screen',
  windowFullScreenChanged: 'window:full-screen-changed',
  printPages: 'file:print',
  clipboardRead: 'clipboard:read',
  clipboardWriteImage: 'clipboard:write-image',
  clipboardWriteText: 'clipboard:write-text',
  revealInFolder: 'file:reveal',
  fontsList: 'fonts:list',
  fontsRead: 'fonts:read',
  defaultPdfCheck: 'app:default-pdf-check',
  defaultPdfOpenSettings: 'app:default-pdf-settings',
  updateGet: 'update:get',
  updateCheck: 'update:check',
  updateInstall: 'update:install',
  updateSetAuto: 'update:set-auto',
  updateChanged: 'update:changed',
  updateTestSet: 'update:test-set',
  updateTestInstalls: 'update:test-installs',
  updateTestFail: 'update:test-fail'
} as const

/** Where the app is in the update cycle. */
export type UpdatePhase =
  /** Not a packaged install (a dev run or the test harness), so there is nothing to update. */
  | 'unavailable'
  | 'idle'
  | 'checking'
  | 'downloading'
  /** The new version is downloaded and waits for a restart. */
  | 'ready'
  | 'error'

export interface UpdateStatus {
  phase: UpdatePhase
  /** The version that is running. */
  current: string
  /** Whether Folio looks for an update by itself when it starts. */
  autoCheck: boolean
  /** The newer version, once one is known (downloading, ready). */
  version?: string
  /** 0 to 100 while downloading. */
  percent?: number
  /** Release notes for the newer version, as Markdown. */
  notes?: string
  /** Why it failed, or why updates are unavailable. */
  message?: string
  /** When the last check finished (ms since 1970). */
  checkedAt?: number
  /** After a check that found nothing newer. */
  upToDate?: boolean
  /** The check Folio ran by itself at start-up failed, quietly: which step failed. Cleared by the next check. */
  quietFailure?: 'check' | 'download' | null
}

/** A TrueType font installed in Windows; `id` is what `readSystemFont` takes. */
export interface SystemFont {
  id: number
  family: string
  /** The font's PostScript name (what a PDF calls it, such as "Arial-BoldMT"), or "" when it has none. */
  postscript: string
  bold: boolean
  italic: boolean
}

/** Which light/dark setting the window follows. */
export type ThemeSource = 'system' | 'light' | 'dark'

/** Which accent colour the app uses: its own Folio Azure blue, or the one Windows is set to. */
export type AccentSource = 'folio' | 'system'

/** How Windows is set up for colour, which the app's theme is built from. */
export interface Appearance {
  themeSource: ThemeSource
  /** True when the window is showing dark colours (the setting resolved against Windows). */
  dark: boolean
  /** The Windows accent colour as #RRGGBB (used when `accentSource` is 'system'). */
  accent: string
  /** Whether the theme uses Folio's own Folio Azure accent or the Windows accent colour. */
  accentSource: AccentSource
}

/** Page pictures to print through the system print dialog. */
export interface PrintJob {
  title: string
  pages: { /** A JPEG or PNG data URL. */ image: string; widthPt: number; heightPt: number }[]
}

/** What the clipboard holds that a PDF can be made from. */
export interface ClipboardContent {
  /** A PNG of the picture on the clipboard. */
  image?: Uint8Array
  text?: string
}

export interface PrintResult {
  ok: boolean
  reason?: string
}

export interface OpenedFile {
  path: string
  name: string
  data: Uint8Array
}

export interface RecentFile {
  path: string
  name: string
  openedAt: number
  pinned: boolean
  /** Small JPEG data URL of the first page. */
  thumbnail?: string
  /** True when the file needs a password to open. Such a file never gets a thumbnail, so its first page is not kept on disk. */
  locked?: boolean
  /** File size in bytes when it was last seen. */
  size?: number
}

export interface SaveRequest {
  /** Where to write. Omit to ask the user with a Save As dialog. */
  path?: string
  suggestedName: string
  data: Uint8Array
}

export interface FolderFile {
  name: string
  data: Uint8Array
}

export interface SaveResult {
  path: string
  name: string
}

/** An image the user picked to turn into a page. */
export interface ImageFile {
  name: string
  data: Uint8Array
}

export interface OcrWord {
  text: string
  /** Pixels from the top-left of the image that was read. */
  x: number
  y: number
  width: number
  height: number
}

export interface OcrPage {
  /** Size in pixels of the image that was read. */
  width: number
  height: number
  words: OcrWord[]
}

export interface OcrResult {
  pages: OcrPage[]
}

/** What a scan produced: an image, a cancel, or an error to show. */
export type ScanResult = { data: Uint8Array } | { cancelled: true } | { error: string }

export type SourceKind = 'image' | 'text' | 'html' | 'word' | 'excel' | 'powerpoint'

/** A file the user chose to turn into a PDF. */
export interface SourceFile {
  path: string
  name: string
  kind: SourceKind
}

export interface ConvertOptions {
  /** Paper for text and web pages, in points. */
  pageSize: PageDimensions
}

export type ConvertResult = { data: Uint8Array } | { error: string }

/** Which programs on this PC can open Office files. */
export interface Converters {
  word: boolean
  excel: boolean
  powerpoint: boolean
  libreoffice: boolean
}

/** A file made from a PDF, to be saved under a name the user picks. */
export interface ExportRequest {
  suggestedName: string
  data: Uint8Array
}

/** What a digital ID says about its owner. */
export interface CertificateInfo {
  subject: string
  organization: string
  email: string
  issuer: string
  notBefore: string
  notAfter: string
  selfSigned: boolean
}

/** A digital ID file the user picked (the app remembers its path, the password is asked for each time). */
export interface CertificateChoice {
  path: string
  name: string
}

export interface NewCertificateRequest {
  name: string
  organization: string
  email: string
  years: number
  password: string
}

export interface SignRequestOptions {
  certPath: string
  password: string
  reason: string
  location: string
  contact: string
  page: number
  /** Where the signature shows, in points from the top-left of the page; null for an invisible signature. */
  rect: { x: number; y: number; width: number; height: number } | null
  fieldName?: string
}

export type SignResult = { data: Uint8Array } | { error: string }

export interface SignatureReport {
  /** The signature field's own name (the /T entry), which the document's form fields can be matched with. */
  fieldName: string
  /** The PDF object number of the field that holds the signature, or null. */
  fieldObjectId: number | null
  signer: string
  issuer: string
  signedAt: string | null
  reason: string
  location: string
  /** valid: unchanged since signing. modified: changed after signing. invalid: the signature itself fails. unsupported: could not be checked. */
  status: 'valid' | 'modified' | 'invalid' | 'unsupported'
  /** True when the signature covers the whole file. */
  wholeFile: boolean
  selfSigned: boolean
  notBefore: string
  notAfter: string
  message: string
  /** Whether the signer's identity is vouched for by a certificate authority this app trusts. */
  trust: SignatureTrust
  /** The DocMDP level of a certifying signature (1 no changes, 2 form filling and signing, 3 plus comments), or null. */
  certification: 1 | 2 | 3 | null
}

/**
 * What the unprotected copy of a document says about a signature field. A protected file keeps these texts
 * scrambled in its own bytes (which the signature must be checked against), so the app reads them from the copy.
 */
export interface SignatureHint {
  fieldObjectId: number
  fieldName: string
  /** When the signature says it was made (its /M entry), as an ISO date, or empty. */
  signedAt: string
  reason: string
  location: string
}

/** One certificate on the way from the signer up to the certificate authority that is trusted (or where the search stopped). */
export interface TrustPathEntry {
  subject: string
  issuer: string
  notBefore: string
  notAfter: string
  /** SHA-256 of the certificate, the id the trusted-certificate list uses. */
  sha256: string
  /** The certificate itself (DER, base64), so the user can choose to trust it. */
  der: string
  role: 'signer' | 'intermediate' | 'anchor' | 'top'
}

/**
 * trusted: the path reaches a trusted certificate and every check passed.
 * untrusted: the signature is genuine but no trusted certificate vouches for the signer (Acrobat's yellow question mark).
 * failed: a trusted path exists or was expected, but a check failed (revoked, expired when signed, not allowed to issue).
 * unchecked: the signature itself was not good enough to ask.
 */
export interface SignatureTrust {
  state: 'trusted' | 'untrusted' | 'failed' | 'unchecked'
  /** Where the trusted certificate came from, such as "Adobe Acrobat's list on this PC". Empty unless trusted. */
  source: string
  path: TrustPathEntry[]
  revocation: 'good' | 'revoked' | 'unchecked'
  /** The moment the certificates were checked against, and where it came from. */
  referenceTime: string
  timeFrom: 'signer-clock' | 'now'
  notes: string[]
  problems: string[]
}

export interface TrustedCertificate {
  sha256: string
  subject: string
  issuer: string
  notAfter: string
  kind: 'user' | 'file' | 'acrobat'
  label: string
}

export interface TrustListing {
  certificates: TrustedCertificate[]
  /** Whether revocation lists and missing issuers may be fetched from the internet. */
  online: boolean
}

export type TrustImportResult = { added: number; skipped: number; label: string } | { error: string } | null

/** The API the preload script exposes as `window.api`. */
export interface FolioApi {
  /** True when the app was started by the test harness (FOLIO_TEST=1). */
  testMode: boolean
  /** Name used as the author of new annotations. */
  userName: string
  openFileDialog(): Promise<OpenedFile[]>
  readFile(path: string): Promise<OpenedFile | null>
  /** Paths passed on the command line or by the OS before the renderer was ready. */
  takePendingOpen(): Promise<string[]>
  onOpenFiles(listener: (paths: string[]) => void): () => void
  pathForFile(file: File): string
  getRecents(): Promise<RecentFile[]>
  addRecent(path: string): Promise<RecentFile[]>
  removeRecent(path: string): Promise<RecentFile[]>
  pinRecent(path: string, pinned: boolean): Promise<RecentFile[]>
  clearRecents(): Promise<RecentFile[]>
  setRecentThumbnail(path: string, thumbnail: string): Promise<RecentFile[]>
  /** Records whether the file needs a password to open; a locked file loses any thumbnail it had. */
  setRecentLocked(path: string, locked: boolean): Promise<RecentFile[]>
  /** Saves PDF bytes; resolves to null if the user cancelled the Save As dialog. */
  saveFile(request: SaveRequest): Promise<SaveResult | null>
  /** Asks for a folder and writes the files into it. Resolves to null if the user cancelled. */
  saveFilesToFolder(files: FolderFile[]): Promise<{ folder: string; written: number } | null>
  /** Tells the main process whether any document has unsaved changes. */
  setDirty(dirty: boolean): void
  /** Called when the user tries to close the window while documents are dirty. */
  onCloseRequested(listener: () => void): () => void
  /** Closes the window without asking again. */
  closeNow(): void
  /** Asks for image files (PNG, JPEG, GIF, BMP, WebP). */
  openImagesDialog(): Promise<ImageFile[]>
  /** Asks for any files to attach to a document (each up to 50 MB). `tooLarge` names the chosen files that were over the limit and left out. */
  chooseAttachments(): Promise<{ files: ImageFile[]; tooLarge: string[] }>
  /** Language tags Windows can recognise text in, such as "en-US". Empty when text recognition is unavailable. */
  ocrLanguages(): Promise<string[]>
  /** Recognises the text on each PNG image. Rejects with "cancelled" when `ocrCancel` was called. */
  ocrRun(pages: Uint8Array[], language: string): Promise<OcrResult>
  ocrCancel(): void
  onOcrProgress(listener: (done: number, total: number) => void): () => void
  /** Opens the Windows scan dialog and returns the scanned page. */
  scanPage(): Promise<ScanResult>
  /** Asks for files to convert to PDF (images, text, web pages, Word, Excel, PowerPoint). */
  chooseSourceFiles(): Promise<SourceFile[]>
  /** The bytes of a file chosen with `chooseSourceFiles`. */
  readSourceFile(path: string): Promise<Uint8Array | null>
  convertToPdf(path: string, options: ConvertOptions): Promise<ConvertResult>
  converters(): Promise<Converters>
  cancelConvert(): void
  /** Test harness only: allows these paths to be converted without the file dialog. */
  testAllowSources(paths: string[]): Promise<SourceFile[]>
  /** Validates dropped files for Create/Convert to PDF and allows those source paths to be converted. */
  dropSources(paths: string[]): Promise<{ files: SourceFile[]; pdfs: string[]; unsupported: string[] }>
  /** Uses Microsoft Word to turn PDF bytes into a Word document. */
  pdfToWord(pdf: Uint8Array): Promise<ConvertResult>
  /** Saves a made file (docx, xlsx, pptx, txt, html) under a name picked in a Save As dialog. */
  exportFile(request: ExportRequest): Promise<{ path: string; name: string } | null>
  /** Makes a self-signed digital ID (.pfx bytes) to save with `exportFile`. */
  createCertificate(request: NewCertificateRequest): Promise<{ data: Uint8Array } | { error: string }>
  /** Asks for a digital ID file (.pfx or .p12). */
  chooseCertificate(): Promise<CertificateChoice | null>
  inspectCertificate(path: string, password: string): Promise<CertificateInfo | { error: string }>
  signPdf(pdf: Uint8Array, options: SignRequestOptions): Promise<SignResult>
  verifySignatures(pdf: Uint8Array, hints?: SignatureHint[]): Promise<SignatureReport[]>
  /** The certificates the user trusts for checking signatures. */
  trustList(): Promise<TrustListing>
  /** Trusts these certificates (DER, base64). */
  trustAdd(certificates: string[], label: string): Promise<TrustListing>
  /** Asks for certificate files (.cer, .crt, .pem, .p7b) and trusts what they hold. Null if cancelled. */
  trustImportFiles(): Promise<TrustImportResult>
  /** Trusts the certificates in the list Adobe Acrobat keeps for this Windows user, if it is installed. */
  trustImportAcrobat(): Promise<TrustImportResult>
  trustRemove(sha256: string): Promise<TrustListing>
  trustSetOnline(online: boolean): Promise<TrustListing>
  /** Test harness only: allows these digital ID files to be used without the file dialog. */
  testAllowCertificates(paths: string[]): Promise<void>
  /** The sRGB colour profile that ships with Windows, or null if it is missing. */
  pdfaProfile(): Promise<Uint8Array | null>
  /** Asks for a folder and writes image files (png, jpg) into it. */
  exportFilesToFolder(files: { name: string; data: Uint8Array }[]): Promise<{ folder: string; written: number } | null>
  getAppearance(): Promise<Appearance>
  /** Chooses whether the window follows Windows, or is always light or dark. Resolves to the new appearance. */
  setThemeSource(source: ThemeSource): Promise<Appearance>
  /** Chooses Folio Azure or the Windows accent colour for buttons and highlights. */
  setAccentSource(source: AccentSource): Promise<Appearance>
  onAppearanceChanged(listener: (appearance: Appearance) => void): () => void
  /** Quits the app (asking about unsaved changes first). */
  quit(): void
  setFullScreen(on: boolean): void
  onFullScreenChanged(listener: (on: boolean) => void): () => void
  /** Opens the system print dialog for these page pictures. */
  printPages(job: PrintJob): Promise<PrintResult>
  /** The picture or text on the clipboard. */
  readClipboard(): Promise<ClipboardContent>
  /** Puts a PNG picture on the clipboard. Resolves to false if that did not work. */
  writeClipboardImage(png: Uint8Array): Promise<boolean>
  /** Puts text on the clipboard. Resolves to false if that did not work. */
  writeClipboardText(text: string): Promise<boolean>
  /** Shows a file in Windows Explorer, selected. Resolves to false if the file is not there. */
  revealInFolder(path: string): Promise<boolean>
  /** The TrueType fonts installed in Windows. */
  listSystemFonts(): Promise<SystemFont[]>
  /** The bytes of one of the listed fonts, or null. */
  readSystemFont(id: number): Promise<Uint8Array | null>
  /** True when this app is the current user's default for .pdf files. */
  isDefaultPdfViewer(): Promise<boolean>
  /** Opens Windows Settings → Default apps so the user can choose this app. */
  openDefaultAppsSettings(): Promise<void>
  /** The version of the running app (from package.json). */
  appVersion: string
  getUpdateStatus(): Promise<UpdateStatus>
  /** Looks for an update now (an update that is found is downloaded). Resolves to the status after the check. */
  checkForUpdates(): Promise<UpdateStatus>
  /** Quits and installs the downloaded update, then starts the new version. Ask about unsaved changes first. */
  installUpdate(): void
  /** Turns the check at start-up on or off. */
  setAutoUpdate(on: boolean): Promise<UpdateStatus>
  onUpdateStatus(listener: (status: UpdateStatus) => void): () => void
  /** Test harness only: shows this status as if the updater had reported it. */
  testSetUpdateStatus(status: Partial<UpdateStatus>): Promise<UpdateStatus>
  /** Test harness only: how many times an install was asked for (the test app does not really install). */
  testUpdateInstalls(): Promise<number>
  /** Test harness only: reports a failed step (as if the updater had raised an error with this text). */
  testUpdateFail(stage: 'check' | 'download', manual: boolean, text: string): Promise<UpdateStatus>
}
