import { create } from 'zustand'
import { PDF_FORM_FIELD_TYPE, PdfAnnotationSubtype, PdfStandardFont, type PdfWidgetAnnoField } from '@embedpdf/models'
import { getEngine } from '../engine/pdfiumEngine'
import type { PdfAnnotationObject, PdfWidgetAnnoObject } from '../engine/types'
import type { ToolId } from '../viewer/markupTools'
import { newAnnotationBase, pushHistory, undo } from './edits'
import { loadAllMarkup, refreshPage, useMarkup, type HistoryOp } from './markup'
import { runChange } from './pages'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

// Preparing a form: placing fields on a page, and changing or removing them. Fields are widget
// annotations, so creating, changing and deleting them reuses the annotation undo history.

export const FORM_TOOLS: ToolId[] = ['form-text', 'form-check', 'form-radio', 'form-combo', 'form-list', 'form-signature', 'form-button', 'form-date', 'form-image']

interface FormAuthorState {
  /** The field clicked last: the one the others line up with and the one whose properties show. */
  selected: { tabId: string; page: number; id: string } | null
  /** The other fields selected with it, all on the same page. */
  more: string[]
  /** The name new radio buttons join, so they are one group. */
  radioGroup: string
  /** What new fields start with (the gear beside the component list). */
  fontSize: number
  fill: string
  /** The form is shown as someone filling it in would see it: no boxes over the fields. */
  preview: boolean
  /** Where the document stood when the preview began, so everything tried in it can be taken back. */
  previewMark: { tabId: string; undo: number; redo: HistoryOp[]; dirty: boolean } | null
  /** Pictures chosen for image fields in the preview, by the field's id (not kept in the file). */
  previewImages: Record<string, string>
}

export const useFormAuthor = create<FormAuthorState>(() => ({ selected: null, more: [], radioGroup: 'Group1', fontSize: 11, fill: '#FFFFE0', preview: false, previewMark: null, previewImages: {} }))

/** Selects a field. With `add` (Shift or Ctrl held) it joins the fields already selected on its page, or leaves them if it was in them. */
export function selectWidget(tabId: string, page: number, id: string | null, add = false): void {
  const { selected, more } = useFormAuthor.getState()
  if (!id) {
    useFormAuthor.setState({ selected: null, more: [] })
    return
  }
  if (add && selected && selected.tabId === tabId && selected.page === page) {
    const all = [selected.id, ...more]
    if (all.includes(id)) {
      const rest = all.filter((other) => other !== id)
      useFormAuthor.setState({ selected: rest.length > 0 ? { tabId, page, id: rest[rest.length - 1] } : null, more: rest.slice(0, -1) })
    } else {
      useFormAuthor.setState({ selected: { tabId, page, id }, more: all })
    }
    return
  }
  useFormAuthor.setState({ selected: { tabId, page, id }, more: [] })
}

// --- Preview --------------------------------------------------------------------------------

/** Shows the form as someone filling it in would see it. What is typed or chosen in it is not kept (see `endPreview`). */
export function startPreview(tabId: string): void {
  const doc = useMarkup.getState().docs[tabId]
  if (!doc) return
  useFormAuthor.setState({ selected: null, more: [], preview: true, previewMark: { tabId, undo: doc.undo.length, redo: doc.redo, dirty: doc.dirty }, previewImages: {} })
}

/** Takes back everything done since the preview began: fields go back to what they held, and the document is no more changed than it was. */
export async function clearPreview(tabId: string): Promise<void> {
  const mark = useFormAuthor.getState().previewMark
  if (!mark || mark.tabId !== tabId) return
  for (;;) {
    const length = useMarkup.getState().docs[tabId]?.undo.length ?? 0
    if (length <= mark.undo) break
    await undo(tabId)
    if ((useMarkup.getState().docs[tabId]?.undo.length ?? 0) >= length) break
  }
  useMarkup.getState().patch(tabId, { redo: mark.redo, dirty: mark.dirty })
  for (const url of Object.values(useFormAuthor.getState().previewImages)) URL.revokeObjectURL(url)
  useFormAuthor.setState({ previewImages: {} })
}

/** Leaves the preview, clearing what was tried in it. */
export async function endPreview(tabId: string): Promise<void> {
  await clearPreview(tabId)
  useFormAuthor.setState({ preview: false, previewMark: null })
}

/** Selects exactly these fields of one page (the last one is the one the others line up with). */
export function selectWidgets(tabId: string, page: number, ids: string[]): void {
  if (ids.length === 0) selectWidget(tabId, page, null)
  else useFormAuthor.setState({ selected: { tabId, page, id: ids[ids.length - 1] }, more: ids.slice(0, -1) })
}

/** The fields selected in a tab, as they are in the document now, with the one the others line up with. */
export function selectedWidgets(tabId: string): { page: number; widgets: PdfWidgetAnnoObject[]; primary: PdfWidgetAnnoObject | undefined } | null {
  const { selected, more } = useFormAuthor.getState()
  if (!selected || selected.tabId !== tabId) return null
  const onPage = useMarkup.getState().docs[tabId]?.pages[selected.page]?.widgets ?? []
  const widgets = [...more, selected.id].map((id) => onPage.find((widget) => widget.id === id)).filter((widget): widget is PdfWidgetAnnoObject => !!widget)
  return widgets.length > 0 ? { page: selected.page, widgets, primary: onPage.find((widget) => widget.id === selected.id) } : null
}

/** The size, in points, a field gets when the user clicks instead of dragging. */
export const DEFAULT_SIZE: Record<string, [number, number]> = {
  'form-text': [160, 22],
  'form-check': [16, 16],
  'form-radio': [16, 16],
  'form-combo': [160, 22],
  'form-list': [160, 64],
  'form-signature': [200, 50],
  'form-button': [100, 28],
  'form-date': [120, 22],
  'form-image': [100, 100]
}

const PREFIX: Record<string, string> = {
  'form-text': 'Text',
  'form-check': 'Check',
  'form-combo': 'Dropdown',
  'form-list': 'List',
  'form-signature': 'Signature',
  'form-button': 'Button',
  'form-date': 'Date',
  'form-image': 'Image'
}

/** Background colours offered for fields. */
export const FIELD_FILLS = ['transparent', '#FFFFFF', '#FFFFE0', '#E0F0FF', '#E6F4EA']

export const FLAG_READ_ONLY = 1
export const FLAG_REQUIRED = 2

function allFieldNames(tabId: string): Set<string> {
  const doc = useMarkup.getState().docs[tabId]
  return new Set(Object.values(doc?.pages ?? {}).flatMap((page) => page.widgets.map((widget) => widget.field.name)))
}

/** A field name no other field in the document uses, such as Text3. */
export function uniqueName(tabId: string, prefix: string): string {
  const names = allFieldNames(tabId)
  for (let n = 1; ; n++) if (!names.has(`${prefix}${n}`)) return `${prefix}${n}`
}

function report(error: unknown, what: string): void {
  useWorkspace.getState().notify('error', `${what} (${error instanceof Error ? error.message : String(error)})`)
}

/** Places a field of the kind a tool makes in `area` (points from the top-left of the page). */
export async function createField(
  tabId: string,
  page: number,
  tool: ToolId,
  area: { x: number; y: number; width: number; height: number }
): Promise<void> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info || !guard(tabId, 'modify')) return
  // Field names must be unique across the whole document, so every page's fields are read first.
  await loadAllMarkup(tabId)

  if (tool === 'form-signature') {
    const name = uniqueName(tabId, 'Signature')
    const error = await runChange(tabId, 'Add signature field', async (before, current) => {
      const result = await getEngine().addSignatureField({ data: before, password: current.password }, page, area, name)
      return { data: result, password: current.password }
    })
    if (error) report(error, 'Couldn’t add the signature field. Try again.')
    return
  }

  if (tool === 'form-button' || tool === 'form-date' || tool === 'form-image') {
    const kind = tool === 'form-button' ? 'button' : tool === 'form-date' ? 'date' : 'image'
    const name = uniqueName(tabId, PREFIX[tool])
    const error = await runChange(tabId, 'Add field', async (before, current) => ({
      data: await getEngine().addFormField({ data: before, password: current.password }, { kind, page, rect: { x: area.x, y: area.y, width: area.width, height: area.height }, name }),
      password: current.password
    }))
    if (error) report(error, 'Couldn’t add the form field. Try again.')
    return
  }

  const base = newAnnotationBase(page)
  const defaults = useFormAuthor.getState()
  const options = [
    { label: 'Option 1', value: 'Option 1', isSelected: false },
    { label: 'Option 2', value: 'Option 2', isSelected: false },
    { label: 'Option 3', value: 'Option 3', isSelected: false }
  ]
  const field: Record<string, unknown> =
    tool === 'form-text'
      ? { type: PDF_FORM_FIELD_TYPE.TEXTFIELD, name: uniqueName(tabId, 'Text') }
      : tool === 'form-check'
        ? { type: PDF_FORM_FIELD_TYPE.CHECKBOX, name: uniqueName(tabId, 'Check') }
        : tool === 'form-radio'
          ? { type: PDF_FORM_FIELD_TYPE.RADIOBUTTON, name: useFormAuthor.getState().radioGroup || uniqueName(tabId, 'Group'), options: [] }
          : tool === 'form-combo'
            ? { type: PDF_FORM_FIELD_TYPE.COMBOBOX, name: uniqueName(tabId, PREFIX[tool]), options }
            : { type: PDF_FORM_FIELD_TYPE.LISTBOX, name: uniqueName(tabId, PREFIX[tool]), options }
  const widget = {
    ...base,
    type: PdfAnnotationSubtype.WIDGET,
    rect: { origin: { x: area.x, y: area.y }, size: { width: area.width, height: area.height } },
    field: { alternateName: '', value: '', flag: 0, ...field } as unknown as PdfWidgetAnnoField,
    fontFamily: PdfStandardFont.Helvetica,
    fontSize: defaults.fontSize,
    fontColor: '#000000',
    strokeColor: '#505050',
    color: defaults.fill,
    strokeWidth: 1
  } as unknown as PdfWidgetAnnoObject
  if (info.rotated[page]) {
    // On a turned page a field must also be told to turn its text with the page, which takes a change to the
    // file itself; the field is made in the open document first, so the whole step undoes as one.
    const error = await runChange(tabId, 'Add field', async (_before, current) => {
      await getEngine().createAnnotation(current.engineId, page, widget as unknown as PdfAnnotationObject)
      const created = await getEngine().save(current.engineId)
      const data = await getEngine().turnFieldText({ data: created, password: current.password }, page, String(field.name))
      return { data, password: current.password }
    })
    if (error) report(error, 'Couldn’t add the form field. Try again.')
    else selectWidget(tabId, page, widget.id)
    return
  }
  try {
    await getEngine().createAnnotation(info.engineId, page, widget as unknown as PdfAnnotationObject)
    await refreshPage(tabId, page)
    pushHistory(tabId, { kind: 'create', page, annotation: widget as unknown as PdfAnnotationObject })
    selectWidget(tabId, page, widget.id)
  } catch (error) {
    report(error, 'Couldn’t add the form field. Try again.')
  }
}

/** Replaces a field with a changed copy (one undo step). */
export async function changeWidget(tabId: string, page: number, before: PdfWidgetAnnoObject, after: PdfWidgetAnnoObject): Promise<void> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info || !guard(tabId, 'modify')) return
  try {
    await getEngine().updateAnnotation(info.engineId, page, after as unknown as PdfAnnotationObject)
    await refreshPage(tabId, page)
    pushHistory(tabId, { kind: 'update', page, before: before as unknown as PdfAnnotationObject, after: after as unknown as PdfAnnotationObject })
  } catch (error) {
    report(error, 'Couldn’t change the form field. Try again.')
  }
}

/** Replaces several fields of a page with changed copies, as one undoable step. */
export async function changeWidgets(tabId: string, page: number, changes: { before: PdfWidgetAnnoObject; after: PdfWidgetAnnoObject }[], label: string): Promise<void> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info || changes.length === 0 || !guard(tabId, 'modify')) return
  const done: HistoryOp[] = []
  try {
    for (const { before, after } of changes) {
      await getEngine().updateAnnotation(info.engineId, page, after as unknown as PdfAnnotationObject)
      done.push({ kind: 'update', page, before: before as unknown as PdfAnnotationObject, after: after as unknown as PdfAnnotationObject })
    }
  } catch (error) {
    report(error, 'Couldn’t change the form fields. Try again.')
  }
  await refreshPage(tabId, page)
  if (done.length === 1) pushHistory(tabId, done[0])
  else if (done.length > 1) pushHistory(tabId, { kind: 'group', page, label, ops: done })
}

/** Deletes every selected field as one undoable step. */
export async function deleteSelectedWidgets(tabId: string): Promise<void> {
  const chosen = selectedWidgets(tabId)
  if (chosen) await deleteFields(tabId, chosen.page, chosen.widgets)
}

// --- Lining several fields up ---------------------------------------------------------------

export type Arrangement =
  | { kind: 'align'; edge: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' }
  | { kind: 'center'; axis: 'horizontal' | 'vertical' | 'both' }
  | { kind: 'size'; dimension: 'width' | 'height' | 'both' }
  | { kind: 'distribute'; axis: 'horizontal' | 'vertical' }

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Where each box goes for an arrangement. Align and Match size follow `reference` (the field clicked last); Center moves the
 * fields together so their group sits in the middle of the page; Distribute spaces the fields between the outermost two evenly.
 */
export function arrange(boxes: Box[], reference: Box, page: { width: number; height: number }, how: Arrangement): Box[] {
  if (how.kind === 'align') {
    return boxes.map((box) => {
      switch (how.edge) {
        case 'left':
          return { ...box, x: reference.x }
        case 'right':
          return { ...box, x: reference.x + reference.width - box.width }
        case 'hcenter':
          return { ...box, x: reference.x + (reference.width - box.width) / 2 }
        case 'top':
          return { ...box, y: reference.y }
        case 'bottom':
          return { ...box, y: reference.y + reference.height - box.height }
        default:
          return { ...box, y: reference.y + (reference.height - box.height) / 2 }
      }
    })
  }
  if (how.kind === 'size') {
    return boxes.map((box) => ({ ...box, width: how.dimension === 'height' ? box.width : reference.width, height: how.dimension === 'width' ? box.height : reference.height }))
  }
  if (how.kind === 'center') {
    const left = Math.min(...boxes.map((box) => box.x))
    const right = Math.max(...boxes.map((box) => box.x + box.width))
    const top = Math.min(...boxes.map((box) => box.y))
    const bottom = Math.max(...boxes.map((box) => box.y + box.height))
    const dx = how.axis === 'vertical' ? 0 : (page.width - (right - left)) / 2 - left
    const dy = how.axis === 'horizontal' ? 0 : (page.height - (bottom - top)) / 2 - top
    return boxes.map((box) => ({ ...box, x: box.x + dx, y: box.y + dy }))
  }
  // distribute
  if (boxes.length < 3) return boxes
  const horizontal = how.axis === 'horizontal'
  const order = boxes.map((_box, index) => index).sort((a, b) => (horizontal ? boxes[a].x - boxes[b].x : boxes[a].y - boxes[b].y))
  const size = (box: Box): number => (horizontal ? box.width : box.height)
  const start = (box: Box): number => (horizontal ? box.x : box.y)
  const first = boxes[order[0]]
  const last = boxes[order[order.length - 1]]
  const span = start(last) + size(last) - start(first)
  const gap = (span - order.reduce((sum, index) => sum + size(boxes[index]), 0)) / (order.length - 1)
  const result = boxes.map((box) => ({ ...box }))
  let at = start(first)
  for (const index of order) {
    if (horizontal) result[index].x = at
    else result[index].y = at
    at += size(boxes[index]) + gap
  }
  return result
}

/** Lines the selected fields up, as one undoable step. */
export async function arrangeSelected(tabId: string, how: Arrangement): Promise<void> {
  const chosen = selectedWidgets(tabId)
  const size = useWorkspace.getState().documents[tabId]?.pages[chosen?.page ?? 0]
  if (!chosen || !size || chosen.widgets.length < 2) return
  const toBox = (widget: PdfWidgetAnnoObject): Box => ({ x: widget.rect.origin.x, y: widget.rect.origin.y, width: widget.rect.size.width, height: widget.rect.size.height })
  const reference = chosen.primary ?? chosen.widgets[0]
  const moved = arrange(chosen.widgets.map(toBox), toBox(reference), size, how)
  const changes = chosen.widgets
    .map((before, index) => ({ before, after: { ...before, rect: { origin: { x: moved[index].x, y: moved[index].y }, size: { width: moved[index].width, height: moved[index].height } } } as PdfWidgetAnnoObject }))
    .filter(({ before, after }) => Math.abs(before.rect.origin.x - after.rect.origin.x) > 0.01 || Math.abs(before.rect.origin.y - after.rect.origin.y) > 0.01 || Math.abs(before.rect.size.width - after.rect.size.width) > 0.01 || Math.abs(before.rect.size.height - after.rect.size.height) > 0.01)
  await changeWidgets(tabId, chosen.page, changes, 'Arrange fields')
}

/**
 * Deletes fields as one undoable step. The file itself is changed (a field has to leave the form as well as the page), so undoing
 * brings the file back as it was.
 */
async function deleteFields(tabId: string, page: number, widgets: PdfWidgetAnnoObject[]): Promise<void> {
  if (widgets.length === 0 || !guard(tabId, 'modify')) return
  const fields = widgets.map((widget) => ({ page, name: widget.field.name, rect: { x: widget.rect.origin.x, y: widget.rect.origin.y, width: widget.rect.size.width, height: widget.rect.size.height } }))
  const error = await runChange(tabId, widgets.length === 1 ? 'Delete field' : 'Delete fields', async (before, info) => ({
    data: await getEngine().removeFormFields({ data: before, password: info.password }, fields),
    password: info.password
  }))
  if (error) report(error, 'Couldn’t delete the form field. Try again.')
  else {
    selectWidget(tabId, page, null)
    useWorkspace.getState().notify('info', widgets.length === 1 ? 'Deleted the field.' : `Deleted ${widgets.length} fields.`, { label: 'Undo', run: () => void undo(tabId) })
  }
}

export const deleteWidget = (tabId: string, page: number, widget: PdfWidgetAnnoObject): Promise<void> => deleteFields(tabId, page, [widget])
