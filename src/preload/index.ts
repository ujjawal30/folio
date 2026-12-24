import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, type FolioApi } from '@shared/ipc'

const api: FolioApi = {
  testMode: process.argv.includes('--folio-test'),
  userName: decodeURIComponent(
    process.argv.find((arg) => arg.startsWith('--folio-user='))?.slice('--folio-user='.length) ?? ''
  ) || 'User',
  openFileDialog: () => ipcRenderer.invoke(IPC.openDialog),
  readFile: (path) => ipcRenderer.invoke(IPC.readFile, path),
  takePendingOpen: () => ipcRenderer.invoke(IPC.pendingOpen),
  onOpenFiles: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, paths: string[]): void => listener(paths)
    ipcRenderer.on(IPC.openFilesEvent, handler)
    return () => ipcRenderer.removeListener(IPC.openFilesEvent, handler)
  },
  pathForFile: (file) => webUtils.getPathForFile(file),
  getRecents: () => ipcRenderer.invoke(IPC.recentsGet),
  addRecent: (path) => ipcRenderer.invoke(IPC.recentsAdd, path),
  removeRecent: (path) => ipcRenderer.invoke(IPC.recentsRemove, path),
  pinRecent: (path, pinned) => ipcRenderer.invoke(IPC.recentsPin, path, pinned),
  clearRecents: () => ipcRenderer.invoke(IPC.recentsClear),
  setRecentThumbnail: (path, thumbnail) => ipcRenderer.invoke(IPC.recentsThumbnail, path, thumbnail),
  setRecentLocked: (path, locked) => ipcRenderer.invoke(IPC.recentsLocked, path, locked),
  saveFile: (request) => ipcRenderer.invoke(IPC.saveFile, request),
  saveFilesToFolder: (files) => ipcRenderer.invoke(IPC.saveFilesToFolder, files),
  setDirty: (dirty) => ipcRenderer.send(IPC.setDirty, dirty),
  onCloseRequested: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on(IPC.closeRequested, handler)
    return () => ipcRenderer.removeListener(IPC.closeRequested, handler)
  },
  closeNow: () => ipcRenderer.send(IPC.closeNow),
  openImagesDialog: () => ipcRenderer.invoke(IPC.openImagesDialog),
  chooseAttachments: () => ipcRenderer.invoke(IPC.chooseAttachments),
  ocrLanguages: () => ipcRenderer.invoke(IPC.ocrLanguages),
  ocrRun: (pages, language) => ipcRenderer.invoke(IPC.ocrRun, pages, language),
  ocrCancel: () => ipcRenderer.send(IPC.ocrCancel),
  onOcrProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, done: number, total: number): void => listener(done, total)
    ipcRenderer.on(IPC.ocrProgress, handler)
    return () => ipcRenderer.removeListener(IPC.ocrProgress, handler)
  },
  scanPage: () => ipcRenderer.invoke(IPC.scanPage),
  chooseSourceFiles: () => ipcRenderer.invoke(IPC.chooseSources),
  readSourceFile: (path) => ipcRenderer.invoke(IPC.readSource, path),
  convertToPdf: (path, options) => ipcRenderer.invoke(IPC.convertToPdf, path, options),
  converters: () => ipcRenderer.invoke(IPC.converters),
  cancelConvert: () => ipcRenderer.send(IPC.convertCancel),
  dropSources: (paths) => ipcRenderer.invoke(IPC.dropSources, paths),
  testAllowSources: (paths) => ipcRenderer.invoke(IPC.testAllowSources, paths),
  pdfToWord: (pdf) => ipcRenderer.invoke(IPC.pdfToWord, pdf),
  exportFile: (request) => ipcRenderer.invoke(IPC.exportFile, request),
  pdfaProfile: () => ipcRenderer.invoke(IPC.pdfaProfile),
  createCertificate: (request) => ipcRenderer.invoke(IPC.signCreateCertificate, request),
  chooseCertificate: () => ipcRenderer.invoke(IPC.signChooseCertificate),
  inspectCertificate: (path, password) => ipcRenderer.invoke(IPC.signInspectCertificate, path, password),
  signPdf: (pdf, options) => ipcRenderer.invoke(IPC.signSign, pdf, options),
  verifySignatures: (pdf, hints) => ipcRenderer.invoke(IPC.signVerify, pdf, hints),
  testAllowCertificates: (paths) => ipcRenderer.invoke(IPC.signTestAllow, paths),
  trustList: () => ipcRenderer.invoke(IPC.trustList),
  trustAdd: (certificates, label) => ipcRenderer.invoke(IPC.trustAdd, certificates, label),
  trustImportFiles: () => ipcRenderer.invoke(IPC.trustImportFiles),
  trustImportAcrobat: () => ipcRenderer.invoke(IPC.trustImportAcrobat),
  trustRemove: (sha256) => ipcRenderer.invoke(IPC.trustRemove, sha256),
  trustSetOnline: (online) => ipcRenderer.invoke(IPC.trustSetOnline, online),
  exportFilesToFolder: (files) => ipcRenderer.invoke(IPC.exportFolder, files),
  getAppearance: () => ipcRenderer.invoke(IPC.appearanceGet),
  setThemeSource: (source) => ipcRenderer.invoke(IPC.appearanceSetTheme, source),
  setAccentSource: (source) => ipcRenderer.invoke(IPC.appearanceSetAccent, source),
  onAppearanceChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, appearance: Parameters<typeof listener>[0]): void => listener(appearance)
    ipcRenderer.on(IPC.appearanceChanged, handler)
    return () => ipcRenderer.removeListener(IPC.appearanceChanged, handler)
  },
  quit: () => ipcRenderer.send(IPC.appQuit),
  setFullScreen: (on) => ipcRenderer.send(IPC.windowFullScreen, on),
  onFullScreenChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, on: boolean): void => listener(on)
    ipcRenderer.on(IPC.windowFullScreenChanged, handler)
    return () => ipcRenderer.removeListener(IPC.windowFullScreenChanged, handler)
  },
  printPages: (job) => ipcRenderer.invoke(IPC.printPages, job),
  readClipboard: () => ipcRenderer.invoke(IPC.clipboardRead),
  writeClipboardImage: (png) => ipcRenderer.invoke(IPC.clipboardWriteImage, png),
  writeClipboardText: (text) => ipcRenderer.invoke(IPC.clipboardWriteText, text),
  revealInFolder: (path) => ipcRenderer.invoke(IPC.revealInFolder, path),
  listSystemFonts: () => ipcRenderer.invoke(IPC.fontsList),
  readSystemFont: (id) => ipcRenderer.invoke(IPC.fontsRead, id),
  isDefaultPdfViewer: () => ipcRenderer.invoke(IPC.defaultPdfCheck),
  openDefaultAppsSettings: () => ipcRenderer.invoke(IPC.defaultPdfOpenSettings),
  appVersion: process.argv.find((arg) => arg.startsWith('--folio-version='))?.slice('--folio-version='.length) ?? '',
  getUpdateStatus: () => ipcRenderer.invoke(IPC.updateGet),
  checkForUpdates: () => ipcRenderer.invoke(IPC.updateCheck),
  installUpdate: () => ipcRenderer.send(IPC.updateInstall),
  setAutoUpdate: (on) => ipcRenderer.invoke(IPC.updateSetAuto, on),
  onUpdateStatus: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, status: Parameters<typeof listener>[0]): void => listener(status)
    ipcRenderer.on(IPC.updateChanged, handler)
    return () => ipcRenderer.removeListener(IPC.updateChanged, handler)
  },
  testSetUpdateStatus: (status) => ipcRenderer.invoke(IPC.updateTestSet, status),
  testUpdateInstalls: () => ipcRenderer.invoke(IPC.updateTestInstalls),
  testUpdateFail: (stage, manual, text) => ipcRenderer.invoke(IPC.updateTestFail, stage, manual, text)
}

contextBridge.exposeInMainWorld('api', api)
