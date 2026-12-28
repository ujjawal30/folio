import {
  clipboard,
  ClipboardItem,
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  protocol,
  shell,
  systemPreferences,
  Menu
} from 'electron'
import { existsSync } from 'node:fs'
import { readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { basename, extname, isAbsolute, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  IPC,
  type AccentSource,
  type Appearance,
  type ThemeSource,
  type ConvertOptions,
  type ExportRequest,
  type FolderFile,
  type NewCertificateRequest,
  type SignRequestOptions,
  type SignatureHint,
  type OpenedFile,
  type PrintJob,
  type SaveRequest,
  type SaveResult,
  type SourceFile,
  type UpdateStatus
} from '@shared/ipc'
import { FOLIO_ACCENT } from '@shared/brand'
import { createCertificate, inspectCertificate, signPdf, verifySignatures } from './signing'
import { TrustStore, certificatesInFile } from './trust/store'
import type { TrustContext } from './trust/validate'
import { sanitizePageDimensions } from '@shared/pageSizes'
import { cancelConvert, convertToPdf, detectConverters, pdfToWord, sourceKind, SUPPORTED_EXTENSIONS } from './convert'
import { cancelOcr, ocrLanguages, runOcr } from './ocr'
import * as recents from './recents'
import { listSystemFonts, readSystemFont } from './fonts'
import { printPages } from './print'
import { scanOnePage } from './scan'
import { getSettings, saveSettings } from './settings'
import { ensureOpenWithRegistered, isDefaultPdfViewer, openDefaultAppsSettings } from './fileAssoc'
import {
  checkForUpdates,
  getUpdateStatus,
  initUpdater,
  installUpdate,
  scheduleStartupCheck,
  setAutoUpdate,
  testFail,
  testInstallRequests,
  testSetStatus
} from './updater'

const TITLE_BAR_HEIGHT = 36
// Characters Windows does not allow in file names, plus control characters.
// eslint-disable-next-line no-control-regex
const INVALID_FILE_NAME_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f]/g
const RENDERER_ROOT = resolve(__dirname, '../renderer')
const APP_ORIGIN = 'app://-'

// The renderer is served from a privileged scheme in production so that module
// workers and fetch() of the PDFium WebAssembly file work (they do not from file://).
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
  }
])

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'"
].join('; ')

let mainWindow: BrowserWindow | null = null
let rendererReady = false
let pendingOpen: string[] = []
/** True while any open document has unsaved changes. */
let hasUnsavedChanges = false
let forceClose = false
/** Files the user opened or saved in this session. Saving is limited to these. */
const knownPaths = new Set<string>()
/** Files the user picked to convert, the only ones the converters will read. */
const sourcePaths = new Set<string>()
const EXPORT_FILE_EXTENSIONS = new Set(['.docx', '.xlsx', '.pptx', '.txt', '.html', '.pfx'])
/** Digital ID files the user picked or made: the only ones signing will open. */
const certificatePaths = new Set<string>()
const EXPORT_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg'])
const MAX_SOURCE_BYTES = 512 * 1024 * 1024

function isPdfPath(path: string): boolean {
  return isAbsolute(path) && extname(path).toLowerCase() === '.pdf' && existsSync(path)
}

function pdfPathsFromArgv(argv: string[]): string[] {
  const args = argv.slice(app.isPackaged ? 1 : 2)
  return args.filter((arg) => !arg.startsWith('-') && isPdfPath(resolve(arg))).map((a) => resolve(a))
}

/** The Windows accent colour as #RRGGBB (Windows reports RRGGBBAA). */
function accentColor(): string {
  try {
    return `#${systemPreferences.getAccentColor().slice(0, 6)}`
  } catch {
    return FOLIO_ACCENT
  }
}

function appearance(): Appearance {
  return { themeSource: nativeTheme.themeSource, dark: nativeTheme.shouldUseDarkColors, accent: accentColor(), accentSource: getSettings().accentSource }
}

function symbolColor(): string {
  return nativeTheme.shouldUseDarkColors ? '#ffffff' : '#1b1b1b'
}

function createWindow(): void {
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'assets', 'folio.ico')
    : join(app.getAppPath(), 'assets', 'folio.ico')
  const icon = existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined

  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 560,
    show: false,
    title: 'Folio',
    icon,
    backgroundColor: '#00000000',
    backgroundMaterial: 'mica',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: symbolColor(), height: TITLE_BAR_HEIGHT },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      additionalArguments: [
        `--folio-user=${encodeURIComponent(userInfo().username)}`,
        `--folio-version=${app.getVersion()}`,
        ...(process.env['FOLIO_TEST'] ? ['--folio-test'] : [])
      ]
    }
  })
  mainWindow = window
  rendererReady = false

  window.once('ready-to-show', () => window.show())
  window.on('enter-full-screen', () => window.webContents.send(IPC.windowFullScreenChanged, true))
  window.on('leave-full-screen', () => window.webContents.send(IPC.windowFullScreenChanged, false))
  window.on('close', (event) => {
    // Let the renderer ask about unsaved changes first; it calls closeNow when it is done.
    if (hasUnsavedChanges && !forceClose) {
      event.preventDefault()
      window.webContents.send(IPC.closeRequested)
    }
  })
  window.on('closed', () => {
    mainWindow = null
    rendererReady = false
    hasUnsavedChanges = false
    forceClose = false
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    // What a link in a document may open: a web page, a new mail, a call or a text message. Nothing else (no files, no scripts).
    if (/^(https?|mailto|tel|sms):/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(APP_ORIGIN) && url !== process.env['ELECTRON_RENDERER_URL']) {
      event.preventDefault()
    }
  })

  if (!app.isPackaged) {
    window.webContents.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') window.webContents.toggleDevTools()
    })
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void window.loadURL(`${APP_ORIGIN}/index.html`)
  }
}

function registerAppProtocol(): void {
  protocol.handle('app', async (request) => {
    const { pathname } = new URL(request.url)
    const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname)
    const target = resolve(RENDERER_ROOT, `.${relative}`)
    if (!target.startsWith(RENDERER_ROOT + sep)) {
      return new Response('Forbidden', { status: 403 })
    }
    const response = await net.fetch(pathToFileURL(target).toString())
    const headers = new Headers(response.headers)
    headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY)
    return new Response(response.body, { status: response.status, headers })
  })
}

async function readPdf(path: string): Promise<OpenedFile | null> {
  if (!isPdfPath(path)) return null
  try {
    if (!(await stat(path)).isFile()) return null
    const buffer = await readFile(path)
    knownPaths.add(path)
    return {
      path,
      name: basename(path),
      data: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    }
  } catch {
    return null
  }
}

function deliverOpenRequest(paths: string[]): void {
  if (paths.length === 0) return
  if (mainWindow && rendererReady) {
    mainWindow.webContents.send(IPC.openFilesEvent, paths)
  } else {
    pendingOpen.push(...paths)
  }
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
}

function registerIpc(): void {
  ipcMain.handle(IPC.openDialog, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: 'Open PDF',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF documents', extensions: ['pdf'] }]
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled) return []
    const files = await Promise.all(result.filePaths.map(readPdf))
    return files.filter((file): file is OpenedFile => file !== null)
  })

  ipcMain.handle(IPC.openImagesDialog, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: 'Add images',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'] }]
    }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled) return []
    return Promise.all(
      result.filePaths.map(async (path) => ({ name: basename(path), data: new Uint8Array(await readFile(path)) }))
    )
  })

  ipcMain.handle(IPC.chooseAttachments, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = { title: 'Attach files', properties: ['openFile', 'multiSelections'] }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled) return { files: [], tooLarge: [] }
    const files: { name: string; data: Uint8Array }[] = []
    const tooLarge: string[] = []
    for (const path of result.filePaths) {
      if ((await stat(path)).size > 50 * 1024 * 1024) {
        tooLarge.push(basename(path))
        continue
      }
      files.push({ name: basename(path), data: new Uint8Array(await readFile(path)) })
    }
    return { files, tooLarge }
  })

  const describeSource = (path: string): SourceFile | null => {
    const kind = sourceKind(path)
    return kind ? { path, name: basename(path), kind } : null
  }

  ipcMain.handle(IPC.chooseSources, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: 'Choose files to convert to PDF',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Supported files', extensions: SUPPORTED_EXTENSIONS },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'] },
        { name: 'Word, Excel and PowerPoint', extensions: ['doc', 'docx', 'docm', 'rtf', 'odt', 'xls', 'xlsx', 'xlsm', 'csv', 'ods', 'ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'odp'] },
        { name: 'Text and web pages', extensions: ['txt', 'md', 'log', 'html', 'htm'] }
      ]
    }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled) return []
    const files = result.filePaths.map(describeSource).filter((file): file is SourceFile => file !== null)
    for (const file of files) sourcePaths.add(file.path)
    return files
  })

  if (process.env['FOLIO_TEST']) {
    // A native dialog cannot be driven from a script, so the test harness names the files itself.
    ipcMain.handle(IPC.testAllowSources, (_event, paths: unknown) => {
      const files = (Array.isArray(paths) ? paths : [])
        .filter((path): path is string => typeof path === 'string' && isAbsolute(path))
        .map(describeSource)
        .filter((file): file is SourceFile => file !== null)
      for (const file of files) sourcePaths.add(file.path)
      return files
    })
  }

  ipcMain.handle(IPC.readSource, async (_event, path: unknown) => {
    if (typeof path !== 'string' || !sourcePaths.has(path)) return null
    const info = await stat(path)
    if (!info.isFile() || info.size > MAX_SOURCE_BYTES) return null
    return new Uint8Array(await readFile(path))
  })

  ipcMain.handle(IPC.convertToPdf, async (_event, path: unknown, options: ConvertOptions) => {
    if (typeof path !== 'string' || !sourcePaths.has(path)) return { error: 'Folio can’t find that file any more. Choose it again.' }
    const kind = sourceKind(path)
    if (!kind) return { error: 'Folio can’t convert this type of file. Try a PDF, image, Word, Excel, PowerPoint, text or HTML file.' }
    return convertToPdf(path, kind, { pageSize: sanitizePageDimensions(options?.pageSize) })
  })
  ipcMain.handle(IPC.converters, () => detectConverters())
  ipcMain.on(IPC.convertCancel, () => cancelConvert())

  ipcMain.handle(IPC.dropSources, async (_event, paths: unknown) => {
    const files: SourceFile[] = []
    const pdfs: string[] = []
    const unsupported: string[] = []
    for (const candidate of Array.isArray(paths) ? paths : []) {
      if (typeof candidate !== 'string' || !isAbsolute(candidate)) continue
      try {
        if (!(await stat(candidate)).isFile()) continue
      } catch {
        continue
      }
      if (extname(candidate).toLowerCase() === '.pdf') {
        pdfs.push(basename(candidate))
        continue
      }
      const source = describeSource(candidate)
      if (source) {
        sourcePaths.add(source.path)
        files.push(source)
      } else {
        unsupported.push(basename(candidate))
      }
    }
    return { files, pdfs, unsupported }
  })

  ipcMain.handle(IPC.pdfToWord, (_event, pdf: unknown) => {
    if (!(pdf instanceof Uint8Array)) return { error: 'Something went wrong with that request. Try again.' }
    return pdfToWord(pdf)
  })

  // Where made files go: a name picked in a dialog (or, in the test harness, a fixed folder).
  const uniquePath = (folder: string, name: string): string => {
    const safe = basename(name).replace(INVALID_FILE_NAME_CHARACTERS, '_')
    const extension = extname(safe)
    const stem = safe.slice(0, safe.length - extension.length) || 'document'
    let target = join(folder, `${stem}${extension}`)
    for (let n = 2; existsSync(target); n++) target = join(folder, `${stem} (${n})${extension}`)
    return target
  }

  ipcMain.handle(IPC.exportFile, async (event, request: ExportRequest) => {
    if (!request || !(request.data instanceof Uint8Array) || typeof request.suggestedName !== 'string') {
      throw new Error('Folio couldn’t save the file. Try again.')
    }
    const extension = extname(request.suggestedName).toLowerCase()
    if (!EXPORT_FILE_EXTENSIONS.has(extension)) throw new Error('Folio can’t save this type of file.')
    const testFolder = process.env['FOLIO_TEST_FOLDER']
    let target: string
    if (testFolder) {
      target = uniquePath(testFolder, request.suggestedName)
    } else {
      const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: Electron.SaveDialogOptions = {
        title: 'Save as',
        defaultPath: basename(request.suggestedName),
        filters: [{ name: extension.slice(1).toUpperCase() + ' file', extensions: [extension.slice(1)] }]
      }
      const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return null
      target = extname(result.filePath).toLowerCase() === extension ? result.filePath : `${result.filePath}${extension}`
    }
    await writeFile(target, request.data)
    if (extension === '.pfx') certificatePaths.add(target)
    return { path: target, name: basename(target) }
  })

  const failure = (error: unknown): { error: string } => ({ error: error instanceof Error ? error.message : String(error) })

  ipcMain.handle(IPC.pdfaProfile, async () => {
    try {
      const profile = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'spool', 'drivers', 'color', 'sRGB Color Space Profile.icm')
      return new Uint8Array(await readFile(profile))
    } catch {
      return null
    }
  })

  ipcMain.handle(IPC.signCreateCertificate, async (_event, request: NewCertificateRequest) => {
    try {
      return { data: await createCertificate(request) }
    } catch (error) {
      return failure(error)
    }
  })

  ipcMain.handle(IPC.signChooseCertificate, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a digital ID',
      properties: ['openFile'],
      filters: [{ name: 'Digital IDs', extensions: ['pfx', 'p12'] }]
    }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths[0]) return null
    certificatePaths.add(result.filePaths[0])
    return { path: result.filePaths[0], name: basename(result.filePaths[0]) }
  })

  if (process.env['FOLIO_TEST']) {
    ipcMain.handle(IPC.signTestAllow, (_event, paths: unknown) => {
      for (const path of Array.isArray(paths) ? paths : []) if (typeof path === 'string' && isAbsolute(path)) certificatePaths.add(path)
    })
  }

  ipcMain.handle(IPC.signInspectCertificate, async (_event, path: unknown, password: unknown) => {
    try {
      if (typeof path !== 'string' || !certificatePaths.has(path) || typeof password !== 'string') throw new Error('Folio can’t find that digital ID. Choose it again.')
      return inspectCertificate(new Uint8Array(await readFile(path)), password)
    } catch (error) {
      return failure(error)
    }
  })

  ipcMain.handle(IPC.signSign, async (_event, pdf: unknown, options: SignRequestOptions) => {
    try {
      if (!(pdf instanceof Uint8Array) || !options || typeof options.certPath !== 'string' || !certificatePaths.has(options.certPath)) {
        throw new Error('Folio can’t find that digital ID. Choose it again.')
      }
      const identity = new Uint8Array(await readFile(options.certPath))
      return { data: await signPdf(pdf, identity, options) }
    } catch (error) {
      return failure(error)
    }
  })

  // The certificates trusted for checking signatures live under the user's data folder, like Acrobat's list under %APPDATA%.
  const trustStore = new TrustStore(join(app.getPath('userData'), 'trust'))
  const trustContext: TrustContext = {
    store: trustStore,
    cacheDir: join(app.getPath('userData'), 'trust', 'crl'),
    // Chromium's network stack follows the Windows proxy settings, which Node's own fetch does not (Acrobat does the same through WinINET).
    fetchBytes: async (url) => {
      const response = await net.fetch(url, { signal: AbortSignal.timeout(15_000) })
      if (!response.ok) throw new Error(`The server returned an error (${response.status}).`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.length > 32 * 1024 * 1024) throw new Error('The download was too large to use.')
      return bytes
    }
  }
  const trustReady = trustStore.load()
  const listing = (): { certificates: ReturnType<TrustStore['list']>; online: boolean } => ({ certificates: trustStore.list(), online: trustStore.online })

  ipcMain.handle(IPC.signVerify, async (_event, pdf: unknown, hints: unknown) => {
    if (!(pdf instanceof Uint8Array)) return []
    await trustReady
    const clean: SignatureHint[] = (Array.isArray(hints) ? hints : [])
      .filter((hint): hint is SignatureHint => !!hint && typeof hint.fieldObjectId === 'number' && typeof hint.fieldName === 'string' && typeof hint.signedAt === 'string' && typeof hint.reason === 'string' && typeof hint.location === 'string')
      .slice(0, 256)
    return verifySignatures(pdf, trustContext, clean)
  })
  ipcMain.handle(IPC.trustList, async () => {
    await trustReady
    return listing()
  })
  ipcMain.handle(IPC.trustAdd, async (_event, certificates: unknown, label: unknown) => {
    await trustReady
    if (Array.isArray(certificates) && certificates.length <= 64 && certificates.every((item) => typeof item === 'string')) {
      await trustStore.add(
        certificates.map((item: string) => Buffer.from(item, 'base64')),
        'user',
        typeof label === 'string' ? label.slice(0, 200) : ''
      )
    }
    return listing()
  })
  ipcMain.handle(IPC.trustRemove, async (_event, id: unknown) => {
    await trustReady
    if (typeof id === 'string') await trustStore.remove(id)
    return listing()
  })
  ipcMain.handle(IPC.trustSetOnline, async (_event, online: unknown) => {
    await trustReady
    await trustStore.setOnline(online === true)
    return listing()
  })
  ipcMain.handle(IPC.trustImportFiles, async (event) => {
    await trustReady
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: 'Choose certificates to trust',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Certificates', extensions: ['cer', 'crt', 'pem', 'der', 'p7b', 'p7c', 'acrodata'] }]
    }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    try {
      let added = 0
      let skipped = 0
      for (const path of result.filePaths.slice(0, 20)) {
        if ((await stat(path)).size > 64 * 1024 * 1024) throw new Error(`“${basename(path)}” is too large to be a certificate file. Choose a smaller file.`)
        const found = certificatesInFile(new Uint8Array(await readFile(path)))
        const counts = await trustStore.add(found, 'file', `a file you imported (${basename(path)})`)
        added += counts.added
        skipped += counts.skipped
      }
      return { added, skipped, label: 'files' }
    } catch (error) {
      return failure(error)
    }
  })
  ipcMain.handle(IPC.trustImportAcrobat, async () => {
    await trustReady
    const base = join(process.env['APPDATA'] ?? '', 'Adobe', 'Acrobat')
    const path = ['DC', 'Reader'].map((edition) => join(base, edition, 'Security', 'addressbook.acrodata')).find((candidate) => existsSync(candidate))
    if (!path) return failure(new Error('Folio couldn’t find Adobe Acrobat’s trusted certificates for this Windows account. Install Acrobat or Reader, or import certificates from a file instead.'))
    try {
      const found = certificatesInFile(new Uint8Array(await readFile(path)))
      const counts = await trustStore.add(found, 'acrobat', 'Adobe Acrobat')
      return { ...counts, label: 'Adobe Acrobat' }
    } catch (error) {
      return failure(error)
    }
  })

  ipcMain.handle(IPC.exportFolder, async (event, files: { name: string; data: Uint8Array }[]) => {
    if (!Array.isArray(files) || files.length === 0 || files.length > 5000) throw new Error('Folio couldn’t save the file. Try again.')
    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a folder for the images',
      properties: ['openDirectory', 'createDirectory']
    }
    const testFolder = process.env['FOLIO_TEST_FOLDER']
    const result = testFolder
      ? { canceled: false, filePaths: [testFolder] }
      : parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths[0]) return null
    const folder = result.filePaths[0]
    let written = 0
    for (const file of files) {
      if (!(file.data instanceof Uint8Array) || typeof file.name !== 'string') throw new Error('Folio couldn’t save the file. Try again.')
      if (!EXPORT_IMAGE_EXTENSIONS.has(extname(file.name).toLowerCase())) throw new Error('Only PNG and JPEG images can be saved here.')
      await writeFile(uniquePath(folder, file.name), file.data)
      written++
    }
    return { folder, written }
  })

  ipcMain.handle(IPC.ocrLanguages, () => ocrLanguages())
  ipcMain.handle(IPC.ocrRun, (event, pages: unknown, language: unknown) => {
    if (!Array.isArray(pages) || !pages.every((page) => page instanceof Uint8Array) || typeof language !== 'string') {
      throw new Error('Folio couldn’t start text recognition. Try again.')
    }
    return runOcr(pages as Uint8Array[], language, (done, total) => {
      if (!event.sender.isDestroyed()) event.sender.send(IPC.ocrProgress, done, total)
    })
  })
  ipcMain.on(IPC.ocrCancel, () => cancelOcr())
  ipcMain.handle(IPC.scanPage, () => scanOnePage())

  ipcMain.handle(IPC.readFile, (_event, path: unknown) =>
    typeof path === 'string' ? readPdf(path) : null
  )

  ipcMain.handle(IPC.pendingOpen, () => {
    rendererReady = true
    const paths = pendingOpen
    pendingOpen = []
    return paths
  })

  ipcMain.handle(IPC.saveFile, async (event, request: SaveRequest): Promise<SaveResult | null> => {
    if (!request || !(request.data instanceof Uint8Array) || typeof request.suggestedName !== 'string') {
      throw new Error('Folio couldn’t save the file. Try again.')
    }
    let target = request.path
    // Only overwrite a file the user opened or saved in this session.
    if (target !== undefined && !knownPaths.has(target)) target = undefined
    if (target === undefined && process.env['FOLIO_TEST_FOLDER']) {
      // The test harness cannot drive a native dialog, so it names the folder up front.
      target = uniquePath(process.env['FOLIO_TEST_FOLDER'], request.suggestedName)
    } else if (target === undefined) {
      const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: Electron.SaveDialogOptions = {
        title: 'Save as',
        defaultPath: basename(request.suggestedName),
        filters: [{ name: 'PDF documents', extensions: ['pdf'] }]
      }
      const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return null
      target = extname(result.filePath).toLowerCase() === '.pdf' ? result.filePath : `${result.filePath}.pdf`
    }
    if (!isAbsolute(target) || extname(target).toLowerCase() !== '.pdf') {
      throw new Error('Folio can only save PDF files here.')
    }
    // Write beside the target and rename, so a failed save never leaves a half-written file.
    const temporary = `${target}.${process.pid}.tmp`
    try {
      await writeFile(temporary, request.data)
      await rename(temporary, target)
    } catch (error) {
      await unlink(temporary).catch(() => undefined)
      throw error
    }
    knownPaths.add(target)
    return { path: target, name: basename(target) }
  })

  ipcMain.handle(
    IPC.saveFilesToFolder,
    async (event, files: FolderFile[]): Promise<{ folder: string; written: number } | null> => {
      if (!Array.isArray(files) || files.length === 0 || files.length > 5000) throw new Error('Folio couldn’t save the file. Try again.')
      const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: Electron.OpenDialogOptions = {
        title: 'Choose a folder for the files',
        properties: ['openDirectory', 'createDirectory']
      }
      // The test harness names the folder up front, because a native dialog cannot be driven from a script.
      const testFolder = process.env['FOLIO_TEST_FOLDER']
      const result = testFolder
        ? { canceled: false, filePaths: [testFolder] }
        : parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options)
      if (result.canceled || !result.filePaths[0]) return null
      const folder = result.filePaths[0]
      let written = 0
      for (const file of files) {
        if (!(file.data instanceof Uint8Array) || typeof file.name !== 'string') throw new Error('Folio couldn’t save the file. Try again.')
        // Only a plain file name is accepted, so nothing can be written outside the chosen folder.
        const safe = basename(file.name).replace(INVALID_FILE_NAME_CHARACTERS, '_')
        const stem = safe.replace(/\.pdf$/i, '') || 'document'
        let target = join(folder, `${stem}.pdf`)
        // Never replace a file that is already there.
        for (let n = 2; existsSync(target); n++) target = join(folder, `${stem} (${n}).pdf`)
        await writeFile(target, file.data)
        written++
      }
      return { folder, written }
    }
  )

  ipcMain.on(IPC.setDirty, (_event, dirty: unknown) => {
    hasUnsavedChanges = dirty === true
  })
  ipcMain.on(IPC.closeNow, () => {
    forceClose = true
    mainWindow?.close()
  })

  ipcMain.handle(IPC.appearanceGet, () => appearance())
  ipcMain.handle(IPC.appearanceSetTheme, async (_event, source: unknown) => {
    const themeSource: ThemeSource = source === 'light' || source === 'dark' ? source : 'system'
    nativeTheme.themeSource = themeSource
    await saveSettings({ themeSource })
    return appearance()
  })
  ipcMain.handle(IPC.appearanceSetAccent, async (_event, source: unknown) => {
    const accentSource: AccentSource = source === 'system' ? 'system' : 'folio'
    await saveSettings({ accentSource })
    return appearance()
  })
  ipcMain.on(IPC.appQuit, () => mainWindow?.close())

  ipcMain.handle(IPC.updateGet, () => getUpdateStatus())
  ipcMain.handle(IPC.updateCheck, () => checkForUpdates(true))
  ipcMain.handle(IPC.updateSetAuto, (_event, on: unknown) => setAutoUpdate(on !== false))
  // The window has already asked about unsaved changes by the time it sends this.
  ipcMain.on(IPC.updateInstall, () => installUpdate())
  if (process.env['FOLIO_TEST']) {
    ipcMain.handle(IPC.updateTestSet, (_event, patch: unknown) =>
      testSetStatus(patch && typeof patch === 'object' ? (patch as Parameters<typeof testSetStatus>[0]) : {})
    )
    ipcMain.handle(IPC.updateTestInstalls, () => testInstallRequests())
    ipcMain.handle(IPC.updateTestFail, (_event, stage: 'check' | 'download', manual: boolean, text: string) =>
      testFail(stage, manual, text)
    )
  }
  ipcMain.on(IPC.windowFullScreen, (_event, on: unknown) => mainWindow?.setFullScreen(on === true))
  ipcMain.handle(IPC.clipboardRead, async () => {
    // Electron's clipboard follows the web API: items with types, and a promise for the text.
    for (const item of await clipboard.read()) {
      if (item.types.includes('image/png')) {
        const blob = await item.getType('image/png')
        return { image: new Uint8Array(await blob.arrayBuffer()) }
      }
    }
    const text = await clipboard.readText()
    return text.trim() === '' ? {} : { text }
  })
  ipcMain.handle(IPC.fontsList, () => listSystemFonts())
  ipcMain.handle(IPC.fontsRead, (_event, id: unknown) => readSystemFont(id))
  ipcMain.handle(IPC.defaultPdfCheck, () => isDefaultPdfViewer())
  ipcMain.handle(IPC.defaultPdfOpenSettings, () => openDefaultAppsSettings())
  ipcMain.handle(IPC.clipboardWriteImage, async (_event, png: unknown) => {
    if (!(png instanceof Uint8Array) || png.byteLength === 0) return false
    try {
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })])
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle(IPC.clipboardWriteText, (_event, text: unknown) => {
    if (typeof text !== 'string' || text.length > 100_000) return false
    try {
      clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle(IPC.revealInFolder, (_event, path: unknown) => {
    // Only a file that exists: this opens Explorer, so nothing else is passed along.
    if (typeof path !== 'string' || !isAbsolute(path) || !existsSync(path)) return false
    shell.showItemInFolder(path)
    return true
  })
  ipcMain.handle(IPC.printPages, async (_event, job: PrintJob) => {
    try {
      return await printPages(job)
    } catch (error) {
      return { ok: false, reason: String(error) }
    }
  })

  ipcMain.handle(IPC.recentsGet, () => recents.getRecents())
  ipcMain.handle(IPC.recentsAdd, (_event, path: string) => recents.addRecent(path))
  ipcMain.handle(IPC.recentsRemove, (_event, path: string) => recents.removeRecent(path))
  ipcMain.handle(IPC.recentsPin, (_event, path: string, pinned: boolean) =>
    recents.pinRecent(path, pinned)
  )
  ipcMain.handle(IPC.recentsClear, () => recents.clearRecents())
  ipcMain.handle(IPC.recentsThumbnail, (_event, path: string, thumbnail: string) =>
    recents.setThumbnail(path, thumbnail)
  )
  ipcMain.handle(IPC.recentsLocked, (_event, path: string, locked: boolean) =>
    recents.setLocked(path, locked)
  )
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => deliverOpenRequest(pdfPathsFromArgv(argv)))

  app.whenReady().then(() => {
    app.setAppUserModelId('com.folio.app')
    // The renderer draws its own menu.
    Menu.setApplicationMenu(null)
    nativeTheme.themeSource = getSettings().themeSource
    // Serve the built renderer from app:// unless the dev server is in use.
    if (!process.env['ELECTRON_RENDERER_URL']) registerAppProtocol()
    registerIpc()
    // Self-register in the Windows registry so the app appears in "Open with"
    // and Windows Settings → Default apps (a no-op after first run / if the
    // installer already did it).
    void ensureOpenWithRegistered()
    pendingOpen = pdfPathsFromArgv(process.argv)
    createWindow()
    initUpdater({
      send: (status: UpdateStatus) => mainWindow?.webContents.send(IPC.updateChanged, status),
      allowClose: () => {
        forceClose = true
      }
    })
    // Waits a few seconds after start-up, then looks for a new version in the background.
    scheduleStartupCheck()

    const announceAppearance = (): void => {
      mainWindow?.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: symbolColor(),
        height: TITLE_BAR_HEIGHT
      })
      mainWindow?.webContents.send(IPC.appearanceChanged, appearance())
    }
    nativeTheme.on('updated', announceAppearance)
    systemPreferences.on('accent-color-changed', announceAppearance)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
