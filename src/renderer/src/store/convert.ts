import { create } from 'zustand'
import type { SourceFile } from '@shared/ipc'
import { LETTER, type PageDimensions } from '@shared/pageSizes'
import { getEngine } from '../engine/pdfiumEngine'
import { startJob } from './activity'
import { openBytes } from './documents'
import { stageImage } from './scan'
import { openWizard } from './wizards'
import { useWorkspace } from './workspace'

// Create PDF: pictures, text, web pages and Office files chosen by the user become PDFs.

export interface CreateSession {
  open: boolean
  files: SourceFile[]
  running: boolean
  done: number
  /** The name of the file being converted. */
  current: string
  errors: string[]
  /** How many PDFs were opened the last time. */
  made: number | null
}

interface CreateStore {
  sessions: Record<string, CreateSession>
  /** Tab id currently running a conversion, since the main process runs one conversion at a time. */
  convertingTabId: string | null
}

export const EMPTY_CREATE_SESSION: CreateSession = { open: false, files: [], running: false, done: 0, current: '', errors: [], made: null }

export const useCreateDialog = create<CreateStore>(() => ({ sessions: {}, convertingTabId: null }))

export const useCreateSession = (tabId: string): CreateSession =>
  useCreateDialog((s) => s.sessions[tabId] ?? EMPTY_CREATE_SESSION)

function patchSession(tabId: string, patch: Partial<CreateSession> | ((current: CreateSession) => CreateSession)): void {
  useCreateDialog.setState((state) => {
    const current = state.sessions[tabId] ?? EMPTY_CREATE_SESSION
    const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch }
    return { sessions: { ...state.sessions, [tabId]: next } }
  })
}

/** Opens the Create a PDF page (on a given entry, such as "scanner"). Also usable as a click handler. */
export const openCreateDialog = (page?: unknown): void => void openWizard('create-pdf', { page: typeof page === 'string' ? page : undefined })

/** Called by a Create/Convert page when it appears: its conversion state lives under `tabId`. */
export const beginCreateSession = (tabId: string): void =>
  useCreateDialog.setState((state) => ({
    sessions: { ...state.sessions, [tabId]: { ...EMPTY_CREATE_SESSION, open: true } }
  }))

export const closeCreateDialog = (tabId: string): void => {
  const { convertingTabId, sessions } = useCreateDialog.getState()
  if (convertingTabId === tabId) window.api.cancelConvert()
  const { [tabId]: _removed, ...rest } = sessions
  useCreateDialog.setState({
    sessions: rest,
    convertingTabId: convertingTabId === tabId ? null : convertingTabId
  })
}

export async function chooseFiles(tabId: string): Promise<void> {
  const chosen = await window.api.chooseSourceFiles()
  if (chosen.length === 0) return
  addSourceFiles(tabId, chosen)
}

export const addSourceFiles = (tabId: string, chosen: SourceFile[]): void => {
  if (chosen.length === 0) return
  patchSession(tabId, (session) => ({
    ...session,
    files: [...session.files, ...chosen.filter((file) => !session.files.some((existing) => existing.path === file.path))],
    errors: [],
    made: null
  }))
}

export const setSingleSourceFile = (tabId: string, file: SourceFile): void =>
  patchSession(tabId, { files: [file], errors: [], made: null })

export const clearSessionFiles = (tabId: string): void =>
  patchSession(tabId, { files: [], errors: [], made: null })

export const removeFile = (tabId: string, path: string): void =>
  patchSession(tabId, (session) => ({ ...session, files: session.files.filter((file) => file.path !== path) }))

const baseName = (name: string): string => name.replace(/\.[^.]+$/, '')

export interface CreateSettings {
  /** Paper size in points. */
  pageSize: PageDimensions
  /** Join everything into one PDF. */
  combine: boolean
}

/** Converts one file. Resolves to the PDF bytes, or throws with a message for the user. */
async function convertOne(file: SourceFile, settings: CreateSettings): Promise<ArrayBuffer> {
  if (file.kind === 'image') {
    const bytes = await window.api.readSourceFile(file.path)
    if (!bytes) throw new Error('Folio couldn’t read this file. Check that it still exists and isn’t open in another program.')
    const page = await stageImage(file.name, bytes)
    URL.revokeObjectURL(page.preview)
    return getEngine().imagesToPdf([{ data: page.data, width: page.width, height: page.height, dpi: page.dpi }], {
      pageSize: settings.pageSize
    })
  }
  const result = await window.api.convertToPdf(file.path, { pageSize: settings.pageSize })
  if ('error' in result) throw new Error(result.error)
  return result.data.buffer.slice(result.data.byteOffset, result.data.byteOffset + result.data.byteLength) as ArrayBuffer
}

/** Converts the chosen files and opens the results in new tabs. */
export async function createPdfs(tabId: string, settings: CreateSettings): Promise<void> {
  const { sessions, convertingTabId } = useCreateDialog.getState()
  const files = sessions[tabId]?.files ?? []
  if (files.length === 0) return
  if (convertingTabId && convertingTabId !== tabId) {
    useWorkspace.getState().notify('info', 'Another conversion is already running. Wait for it to finish.')
    return
  }
  useCreateDialog.setState({ convertingTabId: tabId })
  patchSession(tabId, { running: true, done: 0, current: files[0].name, errors: [], made: null })
  const job = startJob(files.length === 1 ? `Creating a PDF from ${files[0].name}` : `Creating ${files.length} PDFs`)
  const made: { name: string; data: ArrayBuffer }[] = []
  const errors: string[] = []
  try {
    for (const [index, file] of files.entries()) {
      patchSession(tabId, { current: file.name, done: index })
      job.update(index / files.length, file.name)
      try {
        made.push({ name: `${baseName(file.name)}.pdf`, data: await convertOne(file, settings) })
      } catch (error) {
        errors.push(`${file.name}: ${(error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')}`)
      }
      if (!useCreateDialog.getState().sessions[tabId]?.open) {
        job.cancelled('Canceled because you closed Create a PDF')
        return
      }
    }

    try {
      if (settings.combine && made.length > 1) {
        const data = await getEngine().merge(made.map((item) => ({ data: item.data.slice(0), password: '' })))
        await openBytes(`${baseName(made[0].name)} and ${made.length - 1} more.pdf`, data)
      } else {
        for (const item of made) await openBytes(item.name, item.data)
      }
    } catch (error) {
      errors.push(`Couldn’t open the new PDF. ${error instanceof Error ? error.message : String(error)}`)
    }
    const count = settings.combine && made.length > 1 ? 1 : made.length
    if (count === 0) job.fail(errors[0] ?? 'No PDFs were created. Check the files and try again.')
    else job.done(`Created ${count} ${count === 1 ? 'PDF' : 'PDFs'}${errors.length > 0 ? `, ${errors.length} failed` : ''}`, { tabId: useWorkspace.getState().activeTabId })
    if (useCreateDialog.getState().sessions[tabId]?.open) {
      patchSession(tabId, { running: false, done: files.length, current: '', errors, made: count })
    }
    if (count > 0) {
      useWorkspace.getState().notify('info', `Created ${count} ${count === 1 ? 'PDF' : 'PDFs'}. Save to keep the change.`)
    }
  } finally {
    if (useCreateDialog.getState().convertingTabId === tabId) {
      useCreateDialog.setState({ convertingTabId: null })
    }
    if (useCreateDialog.getState().sessions[tabId]?.running) {
      patchSession(tabId, { running: false, current: '' })
    }
  }
}

/** Opens a new one-page blank PDF (US Letter unless a size is given) in a tab of its own, with unsaved changes. */
export async function createBlankPdf(size: PageDimensions = LETTER): Promise<void> {
  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  doc.addPage([size.width, size.height])
  const bytes = await doc.save()
  await openBytes('Untitled.pdf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
}

/** Makes a one-or-more-page text PDF (Helvetica, wrapped lines) from plain text. */
export async function textToPdf(text: string, size: { width: number; height: number }): Promise<ArrayBuffer> {
  const { PDFDocument, StandardFonts } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const fontSize = 11
  // Small pages get small margins.
  const margin = Math.min(54, Math.min(size.width, size.height) * 0.1)
  const lineHeight = fontSize * 1.4
  const maxWidth = size.width - 2 * margin
  // Standard fonts only draw Latin-1; anything else becomes a question mark.
  const clean = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '?')
  const lines: string[] = []
  for (const paragraph of clean.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ')) {
      const next = line === '' ? word : `${line} ${word}`
      if (font.widthOfTextAtSize(next, fontSize) <= maxWidth || line === '') line = next
      else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  const perPage = Math.max(1, Math.floor((size.height - 2 * margin) / lineHeight))
  for (let start = 0; start < lines.length; start += perPage) {
    const page = doc.addPage([size.width, size.height])
    lines.slice(start, start + perPage).forEach((line, index) => {
      page.drawText(line, { x: margin, y: size.height - margin - fontSize - index * lineHeight, size: fontSize, font })
    })
  }
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

/** Makes a PDF from the picture or text on the clipboard and opens it. Resolves to true if one was made. */
export async function createFromClipboard(pageSize: PageDimensions): Promise<boolean> {
  const { notify } = useWorkspace.getState()
  try {
    const content = await window.api.readClipboard()
    if (content.image) {
      const page = await stageImage('Clipboard', content.image)
      URL.revokeObjectURL(page.preview)
      const data = await getEngine().imagesToPdf([{ data: page.data, width: page.width, height: page.height, dpi: page.dpi }], { pageSize })
      await openBytes('Clipboard.pdf', data)
      return true
    }
    if (content.text) {
      await openBytes('Clipboard.pdf', await textToPdf(content.text, pageSize))
      return true
    }
    notify('warning', 'Nothing to paste. Copy an image or some text, then try again.')
  } catch (error) {
    notify('error', `Couldn’t make a PDF from the clipboard. Try again. (${error instanceof Error ? error.message : String(error)})`)
  }
  return false
}
