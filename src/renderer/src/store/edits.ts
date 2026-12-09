import { create } from 'zustand'
import { PdfAnnotationSubtype, type FormFieldValue } from '@embedpdf/models'
import { getEngine } from '../engine/pdfiumEngine'
import type { PdfAnnotationObject, PdfWidgetAnnoObject } from '../engine/types'
import { closeTab } from './actions'
import { replaceDocument } from './documents'
import { loadPageMarkup, refreshPage, useMarkup, type HistoryOp } from './markup'
import { guard, isAllowed } from './permissions'
import { failWithSheet } from './errors'
import { needsPassword, recordLock } from './recentLock'
import { forgetSignatures, useSignatures } from './signing'
import { HOME_TAB_ID, useWorkspace } from './workspace'
import { isMeasurement, measurementLabels } from '../viewer/annotationStyle'

/** Image data for stamp annotations we created, kept so deleting one can be undone. */
const stampData = new Map<string, ArrayBuffer>()

export function rememberStamp(id: string, data: ArrayBuffer): void {
  stampData.set(id, data)
}

const MAX_HISTORY = 200
/** Page changes keep a copy of the whole file, so only so many are kept. */
const MAX_SNAPSHOT_BYTES = 400 * 1024 * 1024

const snapshotBytes = (stack: HistoryOp[]): number =>
  stack.reduce((total, op) => total + (op.kind === 'structure' ? op.before.byteLength : 0), 0)

function docOf(tabId: string) {
  return useWorkspace.getState().documents[tabId]
}

/** Comments need the owner's permission to comment or to fill forms (signing is both); redaction marks need editing. */
function mayChange(tabId: string, annotation?: PdfAnnotationObject): boolean {
  const info = docOf(tabId)
  if (!info) return true
  if (annotation?.type === PdfAnnotationSubtype.REDACT) return guard(tabId, 'modify')
  if (isAllowed(info.security, 'annotate') || isAllowed(info.security, 'forms')) return true
  return guard(tabId, 'annotate')
}

/** The pages a step touched, so each can be read again after it is undone or redone. */
function pagesOf(op: HistoryOp): number[] {
  return op.kind === 'group' ? [...new Set(op.ops.flatMap(pagesOf))] : [op.page]
}

function report(error: unknown, what: string): void {
  const message = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '')
  useWorkspace.getState().notify('error', `${what} (${message})`)
}

/** Fields every new annotation needs. */
export function newAnnotationBase(page: number): Pick<
  PdfAnnotationObject,
  'id' | 'pageIndex' | 'author' | 'created' | 'modified'
> {
  const now = new Date()
  return { id: crypto.randomUUID(), pageIndex: page, author: window.api.userName, created: now, modified: now }
}

export function pushHistory(tabId: string, op: HistoryOp): void {
  const doc = useMarkup.getState().docs[tabId]
  const undo = [...(doc?.undo ?? []).slice(-(MAX_HISTORY - 1)), op]
  // Forget the oldest steps first when the saved copies grow too large.
  while (undo.length > 1 && snapshotBytes(undo) > MAX_SNAPSHOT_BYTES) undo.shift()
  useMarkup.getState().patch(tabId, { undo, redo: [], dirty: true })
}

export function selectAnnotation(tabId: string, id: string | null): void {
  useMarkup.getState().patch(tabId, { selectedId: id, editingId: null })
}

export function editAnnotation(tabId: string, id: string | null): void {
  useMarkup.getState().patch(tabId, { editingId: id, selectedId: id })
}

async function engineCreate(tabId: string, page: number, annotation: PdfAnnotationObject, context?: unknown): Promise<void> {
  const info = docOf(tabId)
  if (!info) return
  await getEngine().createAnnotation(info.engineId, page, annotation, context as never)
}

async function engineRemove(tabId: string, page: number, annotation: PdfAnnotationObject): Promise<void> {
  const info = docOf(tabId)
  if (!info) return
  await getEngine().removeAnnotation(info.engineId, page, annotation)
}

async function engineUpdate(tabId: string, page: number, annotation: PdfAnnotationObject): Promise<void> {
  const info = docOf(tabId)
  if (!info) return
  await getEngine().updateAnnotation(info.engineId, page, annotation)
}

/** Adds an annotation to a page and records it for undo. Resolves to its id, or null on failure. */
export async function addAnnotation(
  tabId: string,
  page: number,
  annotation: PdfAnnotationObject,
  context?: { data: ArrayBuffer }
): Promise<string | null> {
  if (!mayChange(tabId, annotation)) return null
  try {
    await engineCreate(tabId, page, annotation, context)
    if (context) rememberStamp(annotation.id, context.data)
    await refreshPage(tabId, page)
    pushHistory(tabId, { kind: 'create', page, annotation, context })
    useMarkup.getState().patch(tabId, { selectedId: annotation.id })
    return annotation.id
  } catch (error) {
    report(error, 'Couldn’t add the markup. Try again.')
    return null
  }
}

/** Adds several annotations (possibly on different pages) as one undoable step. Resolves to how many were added. */
export async function addAnnotations(
  tabId: string,
  items: { page: number; annotation: PdfAnnotationObject }[],
  label: string
): Promise<number> {
  if (items.length === 0 || !mayChange(tabId, items[0].annotation)) return 0
  const done: HistoryOp[] = []
  try {
    for (const { page, annotation } of items) {
      await engineCreate(tabId, page, annotation)
      done.push({ kind: 'create', page, annotation })
    }
  } catch (error) {
    report(error, 'Couldn’t add all of the markup. Try again.')
  }
  for (const page of new Set(done.map((op) => op.page))) await refreshPage(tabId, page)
  if (done.length > 0) pushHistory(tabId, { kind: 'group', page: done[0].page, label, ops: done })
  return done.length
}

/** Deletes several annotations as one undoable step. Resolves to how many were deleted. */
export async function deleteAnnotations(tabId: string, items: { page: number; annotation: PdfAnnotationObject }[], label: string): Promise<number> {
  if (items.length === 0 || !mayChange(tabId, items[0].annotation)) return 0
  const done: HistoryOp[] = []
  try {
    for (const { page, annotation } of items) {
      await engineRemove(tabId, page, annotation)
      done.push({ kind: 'remove', page, annotation, undoable: true })
    }
  } catch (error) {
    report(error, 'Couldn’t delete all of the markup. Try again.')
  }
  if (done.length === 0) return 0
  for (const page of new Set(done.map((op) => op.page))) await refreshPage(tabId, page)
  const doc = useMarkup.getState().docs[tabId]
  if (done.some((op) => op.kind === 'remove' && (doc?.selectedId === op.annotation.id || doc?.editingId === op.annotation.id))) {
    useMarkup.getState().patch(tabId, { selectedId: null, editingId: null })
  }
  pushHistory(tabId, { kind: 'group', page: done[0].page, label, ops: done })
  return done.length
}

/** Replaces an annotation with a changed copy, for undo as one step. */
export async function changeAnnotation(tabId: string, page: number, after: PdfAnnotationObject): Promise<void> {
  if (!mayChange(tabId, after)) return
  const before = useMarkup.getState().docs[tabId]?.pages[page]?.annotations.find((a) => a.id === after.id)
  if (!before) return
  const updated = { ...after, modified: new Date() } as PdfAnnotationObject
  try {
    await engineUpdate(tabId, page, updated)
    await refreshPage(tabId, page)
    pushHistory(tabId, { kind: 'update', page, before, after: updated })
  } catch (error) {
    report(error, 'Couldn’t change the markup. Try again.')
  }
}

/** Replaces several annotations of a page with changed copies, as one undoable step. */
export async function changeAnnotations(tabId: string, page: number, afters: PdfAnnotationObject[], label: string): Promise<void> {
  if (afters.length === 0 || !mayChange(tabId, afters[0])) return
  const known = useMarkup.getState().docs[tabId]?.pages[page]?.annotations ?? []
  const done: HistoryOp[] = []
  try {
    for (const after of afters) {
      const before = known.find((a) => a.id === after.id)
      if (!before) continue
      const updated = { ...after, modified: new Date() } as PdfAnnotationObject
      await engineUpdate(tabId, page, updated)
      done.push({ kind: 'update', page, before, after: updated })
    }
  } catch (error) {
    report(error, 'Couldn’t change the markup. Try again.')
  }
  await refreshPage(tabId, page)
  if (done.length === 1) pushHistory(tabId, done[0])
  else if (done.length > 1) pushHistory(tabId, { kind: 'group', page, label, ops: done })
}

/** Deletes an annotation; a measurement takes its text label with it, as one undoable step. */
export async function deleteAnnotation(tabId: string, page: number, annotation: PdfAnnotationObject): Promise<void> {
  if (!mayChange(tabId, annotation)) return
  const onPage = useMarkup.getState().docs[tabId]?.pages[page]?.annotations ?? []
  const targets = [annotation, ...(isMeasurement(annotation) ? measurementLabels(annotation, onPage) : [])]
  const done: HistoryOp[] = []
  try {
    for (const target of targets) {
      const data = stampData.get(target.id)
      await engineRemove(tabId, page, target)
      done.push({
        kind: 'remove',
        page,
        annotation: target,
        context: data ? { data } : undefined,
        undoable: target.type !== PdfAnnotationSubtype.STAMP || data !== undefined
      })
    }
  } catch (error) {
    report(error, 'Couldn’t delete the markup. Try again.')
  }
  if (done.length === 0) return
  await refreshPage(tabId, page)
  const doc = useMarkup.getState().docs[tabId]
  if (targets.some((t) => doc?.selectedId === t.id || doc?.editingId === t.id)) {
    useMarkup.getState().patch(tabId, { selectedId: null, editingId: null })
  }
  pushHistory(tabId, done.length === 1 ? done[0] : { kind: 'group', page, label: 'Delete measurement', ops: done })
}

/** Sets a form field and records the previous value so it can be undone. */
export async function setFormValue(
  tabId: string,
  page: number,
  widget: PdfWidgetAnnoObject,
  value: FormFieldValue,
  previous: FormFieldValue
): Promise<void> {
  const info = docOf(tabId)
  if (!info || !guard(tabId, 'forms')) return
  try {
    await getEngine().setFormFieldValue(info.engineId, page, widget, value)
    await refreshPage(tabId, page)
    pushHistory(tabId, { kind: 'form', page, widgetId: widget.id, before: previous, after: value })
  } catch (error) {
    report(error, 'Couldn’t change the form field. Try again.')
  }
}

async function applyForm(tabId: string, page: number, widgetId: string, value: unknown): Promise<void> {
  const info = docOf(tabId)
  const widget = useMarkup.getState().docs[tabId]?.pages[page]?.widgets.find((w) => w.id === widgetId)
  if (!info || !widget) return
  await getEngine().setFormFieldValue(info.engineId, page, widget, value as FormFieldValue)
}

/** Applies a step in one direction. Resolves to the step to keep for going back the other way, or null if it could not be applied. */
async function run(tabId: string, op: HistoryOp, direction: 'forward' | 'backward'): Promise<HistoryOp | null> {
  switch (op.kind) {
    case 'create':
      if (direction === 'forward') await engineCreate(tabId, op.page, op.annotation, op.context)
      else await engineRemove(tabId, op.page, op.annotation)
      return op
    case 'remove':
      if (direction === 'forward') {
        await engineRemove(tabId, op.page, op.annotation)
      } else {
        if (!op.undoable) return null
        await engineCreate(tabId, op.page, op.annotation, op.context)
      }
      return op
    case 'update':
      await engineUpdate(tabId, op.page, direction === 'forward' ? op.after : op.before)
      return op
    case 'form':
      await applyForm(tabId, op.page, op.widgetId, direction === 'forward' ? op.after : op.before)
      return op
    case 'structure': {
      const info = docOf(tabId)
      if (!info) return null
      // Keep the file as it is now, so the step can be taken back the other way.
      const current = await getEngine().save(info.engineId)
      await replaceDocument(tabId, op.before, op.password)
      return { ...op, before: current, password: info.password }
    }
    case 'group': {
      const steps = direction === 'forward' ? op.ops : [...op.ops].reverse()
      for (const inner of steps) await run(tabId, inner, direction)
      return op
    }
  }
}

async function step(tabId: string, from: 'undo' | 'redo'): Promise<void> {
  const doc = useMarkup.getState().docs[tabId]
  const stack = from === 'undo' ? doc?.undo : doc?.redo
  const op = stack?.[stack.length - 1]
  if (!doc || !stack || !op) return
  try {
    const next = await run(tabId, op, from === 'undo' ? 'backward' : 'forward')
    if (!next) {
      useWorkspace.getState().notify('warning', 'That change couldn’t be undone.')
    }
    // A page change reloads the document itself; other steps only touch some pages.
    if (op.kind !== 'structure') for (const page of pagesOf(op)) await loadPageMarkup(tabId, page, true, true)
    const rest = stack.slice(0, -1)
    const other = (from === 'undo' ? doc.redo : doc.undo).concat(next ? [next] : [])
    useMarkup.getState().patch(tabId, {
      undo: from === 'undo' ? rest : other,
      redo: from === 'undo' ? other : rest,
      selectedId: null,
      editingId: null,
      dirty: true
    })
  } catch (error) {
    report(error, from === 'undo' ? 'Couldn’t undo that change. Try again.' : 'Couldn’t redo that change. Try again.')
  }
}

export const undo = (tabId: string): Promise<void> => step(tabId, 'undo')
export const redo = (tabId: string): Promise<void> => step(tabId, 'redo')

// --- Saving -----------------------------------------------------------------

/** Writes the document to its file (or asks for a new one). Resolves to true when it was saved. */
export async function saveDocument(tabId: string, saveAs = false): Promise<boolean> {
  const info = docOf(tabId)
  const workspace = useWorkspace.getState()
  const document = workspace.documents[tabId]
  if (!info || !document) return false
  try {
    const bytes = await getEngine().save(info.engineId)
    const saved = await window.api.saveFile({
      // A file made by extracting or combining has no path yet, so it always asks where to save.
      // After redactions the file is saved as a copy, so the original stays as it was.
      path: saveAs || !document.path || document.saveAsName ? undefined : document.path,
      suggestedName: document.saveAsName ?? document.name,
      data: new Uint8Array(bytes)
    })
    if (!saved) return false
    workspace.updateDocument(tabId, { path: saved.path, name: saved.name, fileSize: bytes.byteLength, saveAsName: undefined })
    if ((useSignatures.getState().reports[tabId]?.length ?? 0) > 0) {
      // Saving rewrites the whole file, so signatures made earlier can no longer be checked.
      workspace.notify('warning', 'Saving this signed file in Folio makes its digital signatures invalid.')
      forgetSignatures(tabId)
    }
    useMarkup.getState().patch(tabId, { dirty: false })
    workspace.setRecents(await window.api.addRecent(saved.path))
    // Protecting or unprotecting changes whether the file may keep a preview on the Home page.
    const locked = await needsPassword(bytes)
    if (locked !== undefined) await recordLock(saved.path, locked)
    workspace.notify('info', `Saved ${saved.name}.`)
    return true
  } catch (error) {
    // A failed save blocks the work, so it gets the error sheet with a way on, not a toast that fades.
    const retry = (): void => void saveDocument(tabId, saveAs)
    failWithSheet(`Couldn’t save ${document.name}`, error, saveAs ? [{ label: 'Try again', run: retry }] : [{ label: 'Try again', run: retry }, { label: 'Save a copy…', run: () => void saveDocument(tabId, true) }])
    return false
  }
}

// --- Closing with unsaved changes -------------------------------------------

export type CloseChoice = 'save' | 'discard' | 'cancel'

interface ClosePrompt {
  tabIds: string[]
  resolve: (choice: CloseChoice) => void
}

export const useClosePrompt = create<{ prompt: ClosePrompt | null }>(() => ({ prompt: null }))

function askToClose(tabIds: string[]): Promise<CloseChoice> {
  return new Promise((resolve) => useClosePrompt.setState({ prompt: { tabIds, resolve } }))
}

export const isDirty = (tabId: string): boolean => useMarkup.getState().docs[tabId]?.dirty === true

export function dirtyTabs(): string[] {
  const docs = useMarkup.getState().docs
  return useWorkspace
    .getState()
    .tabs.filter((tab) => tab.kind === 'document' && docs[tab.id]?.dirty)
    .map((tab) => tab.id)
}

/** Asks about unsaved changes in `tabIds`, saving if the user wants. Resolves to true if it is safe to go on. */
export async function confirmDiscard(tabIds: string[]): Promise<boolean> {
  const dirty = tabIds.filter(isDirty)
  if (dirty.length === 0) return true
  const choice = await askToClose(dirty)
  if (choice === 'cancel') return false
  if (choice === 'discard') return true
  for (const tabId of dirty) {
    if (!(await saveDocument(tabId))) return false
  }
  return true
}

/** Closes a tab, asking first when it has unsaved changes. */
export async function requestCloseTab(tabId: string): Promise<void> {
  if (tabId === HOME_TAB_ID) return
  if (await confirmDiscard([tabId])) {
    closeTab(tabId)
    useMarkup.getState().drop(tabId)
  }
}

export function requestCloseActiveTab(): void {
  void requestCloseTab(useWorkspace.getState().activeTabId)
}
