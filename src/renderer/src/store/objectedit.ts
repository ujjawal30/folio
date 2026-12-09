import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import type { ObjectOp, PageObject, PageRect, TextBlock, TextEdit } from '../engine/types'
import { apply, boundsAfter, compose, frameTransform, rotate, scale, translate, type Frame, type Matrix } from '../viewer/affine'
import { blockBox, loadBlocks } from '../viewer/pageBlocks'
import { preparePicture } from './imageedit'
import { runChange } from './pages'
import { guard } from './permissions'
import { editArea, rewriteBlock, type BlockPatch } from './textedit'
import { closeEditForm, useWorkspace } from './workspace'
import { arrange, type Arrangement } from './formauthor'

// What is selected on a page in Edit mode: shapes, lines, pictures and text blocks, together. Changing the selection (moving,
// resizing, deleting, formatting, lining up) is always one undo step.

export interface ObjectSelection {
  tabId: string
  page: number
  /** The engine's id for the document when they were read; a change to the document ends the selection. */
  engineId: number
  objects: PageObject[]
  /** Text blocks selected as a whole (a frame, no caret). */
  blocks: TextBlock[]
}

/** Where the items of a selection should be found again once an edit has rewritten the page (an index may change; a place does not). */
export interface ObjectTargets {
  tabId: string
  page: number
  targets: PageObject[]
  blocks: { text: string; box: PageRect }[]
}

interface ObjectEditStore {
  selection: ObjectSelection | null
  pending: ObjectTargets | null
  busy: boolean
}

export const useObjectEdit = create<ObjectEditStore>(() => ({ selection: null, pending: null, busy: false }))

/** The selection in the tab being looked at (a selection in another tab is not shown). */
export function useActiveSelection(): ObjectSelection | null {
  const activeTab = useWorkspace((s) => s.activeTabId)
  return useObjectEdit((s) => (s.selection && s.selection.tabId === activeTab ? s.selection : null))
}

const engineIdOf = (tabId: string): number => useWorkspace.getState().documents[tabId]?.engineId ?? -1

const hereOf = (tabId: string, page: number): ObjectSelection | null => {
  const { selection } = useObjectEdit.getState()
  return selection && selection.tabId === tabId && selection.page === page ? selection : null
}

export function selectItems(tabId: string, page: number, objects: PageObject[], blocks: TextBlock[]): void {
  if (objects.length + blocks.length > 0) closeEditForm(tabId)
  useObjectEdit.setState({ selection: objects.length + blocks.length === 0 ? null : { tabId, page, engineId: engineIdOf(tabId), objects, blocks } })
}

/** Selects these objects, and nothing else. */
export const selectObjects = (tabId: string, page: number, objects: PageObject[]): void => selectItems(tabId, page, objects, [])

export function clearObjectSelection(): void {
  useObjectEdit.setState({ selection: null, pending: null })
}

/** Adds an object to the selection, or takes it out if it is in it (for Shift or Ctrl held on a click). */
export function toggleObject(tabId: string, page: number, object: PageObject): void {
  const here = hereOf(tabId, page)
  const objects = here?.objects ?? []
  const has = objects.some((other) => other.index === object.index)
  selectItems(tabId, page, has ? objects.filter((other) => other.index !== object.index) : [...objects, object], here?.blocks ?? [])
}

const sameBlockPlace = (a: TextBlock, b: TextBlock): boolean => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && a.lines.length === b.lines.length

/** Adds a text block to the selection, or takes it out if it is in it. */
export function toggleBlock(tabId: string, page: number, block: TextBlock): void {
  const here = hereOf(tabId, page)
  const blocks = here?.blocks ?? []
  const has = blocks.some((other) => sameBlockPlace(other, block))
  selectItems(tabId, page, here?.objects ?? [], has ? blocks.filter((other) => !sameBlockPlace(other, block)) : [...blocks, block])
}

export const sameObject = (a: PageObject, b: PageObject): boolean => a.index === b.index

/**
 * The objects of a freshly read page that are the ones an edit was about: for each target, the unused object nearest to it in place
 * and size (the index may have changed, the place has not changed much).
 */
export function matchTargets(objects: PageObject[], targets: PageObject[]): PageObject[] {
  const used = new Set<number>()
  const found: PageObject[] = []
  for (const target of targets) {
    let best: PageObject | null = null
    let bestScore = Infinity
    for (const object of objects) {
      if (used.has(object.index) || object.kind !== target.kind) continue
      const centre = Math.hypot(object.x + object.width / 2 - (target.x + target.width / 2), object.y + object.height / 2 - (target.y + target.height / 2))
      const size = Math.abs(object.width - target.width) + Math.abs(object.height - target.height)
      const score = centre + size * 0.5
      if (centre < 4 && score < bestScore) {
        best = object
        bestScore = score
      }
    }
    if (best) {
      used.add(best.index)
      found.push(best)
    }
  }
  return found
}

/** The text blocks of a freshly read page that are the ones an edit was about: the same words, nearest to where they should be. */
export function matchBlocks(blocks: TextBlock[], targets: { text: string; box: PageRect }[]): TextBlock[] {
  const used = new Set<TextBlock>()
  const found: TextBlock[] = []
  for (const target of targets) {
    let best: TextBlock | null = null
    let bestDistance = Infinity
    for (const block of blocks) {
      if (used.has(block) || block.text !== target.text) continue
      const box = blockBox(block)
      const distance = Math.hypot(box.x + box.width / 2 - (target.box.x + target.box.width / 2), box.y + box.height / 2 - (target.box.y + target.box.height / 2))
      if (distance < 6 + 0.25 * target.box.width && distance < bestDistance) {
        best = block
        bestDistance = distance
      }
    }
    if (best) {
      used.add(best)
      found.push(best)
    }
  }
  return found
}

function failure(error: Error, what: string): void {
  useWorkspace.getState().notify('error', `${what} (${error.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')})`)
}

interface Plan {
  label: string
  /** What happens to each selected object (none leaves it alone). */
  object?: (object: PageObject) => ObjectOp | null
  /** How each selected text block is changed, given the room it has to be set in. */
  block?: (block: TextBlock, area: { left: number; width: number }) => BlockPatch | null
  /** Where the selection is afterwards (null: gone). */
  objectAfter?: (object: PageObject) => PageObject | null
  blockAfter?: (block: TextBlock) => { text: string; box: PageRect } | null
}

/** Applies a plan to a selection of one page with one step of Undo: objects first, then text, in one rewrite of the file. */
async function change(tabId: string, page: number, objects: PageObject[], blocks: TextBlock[], plan: Plan): Promise<boolean> {
  if (objects.length + blocks.length === 0 || !guard(tabId, 'modify')) return false
  const info = useWorkspace.getState().documents[tabId]
  const size = info?.pages[page]
  if (!info || !size) return false
  useObjectEdit.setState({ busy: true })
  try {
    let notes: string[] = []
    const objectEdits = objects
      .map((object) => ({ object, op: plan.object?.(object) ?? null }))
      .filter((entry): entry is { object: PageObject; op: ObjectOp } => !!entry.op)
      .map(({ object, op }) => ({ page, index: object.index, frame: { x: object.x, y: object.y, width: object.width, height: object.height }, op }))
    const everyBlock = blocks.length > 0 ? await loadBlocks(info.engineId, page) : []
    const textEdits: TextEdit[] = []
    for (const block of blocks) {
      const patch = plan.block?.(block, editArea(block, everyBlock, size.width))
      if (patch) textEdits.push(await rewriteBlock(tabId, page, block, editArea(block, everyBlock, size.width), patch))
    }
    const error = await runChange(tabId, plan.label, async (before, current) => {
      let data = before
      if (objectEdits.length > 0) {
        const result = await getEngine().editObjects({ data, password: current.password }, objectEdits)
        data = result.data
        notes = [...notes, ...result.notes]
      }
      if (textEdits.length > 0) {
        const result = await getEngine().editText({ data, password: current.password }, textEdits)
        data = result.data
        notes = [...notes, ...result.notes]
      }
      return { data, password: current.password }
    })
    if (error) {
      failure(error, `Couldn’t ${plan.label.toLowerCase()}. Try again.`)
      return false
    }
    for (const note of notes) useWorkspace.getState().notify('warning', note)
    const targets = objects.map((object) => (plan.objectAfter ? plan.objectAfter(object) : object)).filter((object): object is PageObject => !!object)
    const blockTargets = blocks
      .map((block) => (plan.blockAfter ? plan.blockAfter(block) : { text: block.text, box: blockBox(block) }))
      .filter((target): target is { text: string; box: PageRect } => !!target)
    useObjectEdit.setState({ selection: null, pending: targets.length + blockTargets.length > 0 ? { tabId, page, targets, blocks: blockTargets } : null })
    return true
  } finally {
    useObjectEdit.setState({ busy: false })
  }
}

/** The object as it will be after a map: the same place if it only turns, otherwise the box the map gives. */
function mapped(object: PageObject, matrix: Matrix): PageObject {
  if (object.angle !== 0) {
    const [x, y] = apply(matrix, object.x + object.width / 2, object.y + object.height / 2)
    return { ...object, x: x - object.width / 2, y: y - object.height / 2 }
  }
  return { ...object, ...boundsAfter(object, matrix) }
}

/**
 * How a map changes a text block: a move or a plain scale carries over (a map that scales both ways equally also scales the text);
 * a turn, a flip or a shear moves the block's middle only, and a turned block is only ever moved.
 */
function patchForMap(block: TextBlock, area: { left: number; width: number }, matrix: Matrix): BlockPatch {
  const [a, b, c, d] = matrix
  const baseline = block.lines[0].baseline
  const plain = Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 && a > 0 && d > 0
  if (block.angle !== 0 || !plain) {
    const box = blockBox(block)
    const [x, y] = apply(matrix, box.x + box.width / 2, box.y + box.height / 2)
    return { left: area.left + x - (box.x + box.width / 2), baseline: baseline + y - (box.y + box.height / 2) }
  }
  const [x, y] = apply(matrix, area.left, baseline)
  const uniform = Math.abs(a - d) < 1e-3 * Math.max(a, d)
  return { left: x, baseline: y, width: Math.max(area.width * a, 12), ...(uniform && Math.abs(a - 1) > 1e-6 ? { size: Math.min(400, Math.max(4, Math.round(block.size * a * 10) / 10)) } : {}) }
}

function blockAfterMap(block: TextBlock, matrix: Matrix): { text: string; box: PageRect } {
  const box = blockBox(block)
  const [a, b, c, d] = matrix
  if (block.angle !== 0 || Math.abs(b) > 1e-6 || Math.abs(c) > 1e-6 || a <= 0 || d <= 0) {
    const [x, y] = apply(matrix, box.x + box.width / 2, box.y + box.height / 2)
    return { text: block.text, box: { ...box, x: x - box.width / 2, y: y - box.height / 2 } }
  }
  return { text: block.text, box: boundsAfter(box, matrix) }
}

/** Applies one map to everything selected, moving, resizing, flipping or turning it together. */
export const transformSelection = (tabId: string, page: number, objects: PageObject[], blocks: TextBlock[], matrix: Matrix, label = 'Edit objects'): Promise<boolean> =>
  change(tabId, page, objects, blocks, {
    label,
    object: () => ({ kind: 'transform', matrix }),
    block: (block, area) => patchForMap(block, area, matrix),
    objectAfter: (object) => mapped(object, matrix),
    blockAfter: (block) => blockAfterMap(block, matrix)
  })

/** Applies one map to objects only. */
export const transformObjects = (tabId: string, page: number, objects: PageObject[], matrix: Matrix, label = 'Edit objects'): Promise<boolean> => transformSelection(tabId, page, objects, [], matrix, label)

export const deleteSelection = (tabId: string, page: number, objects: PageObject[], blocks: TextBlock[]): Promise<boolean> =>
  change(tabId, page, objects, blocks, {
    label: objects.length + blocks.length === 1 ? 'Delete object' : 'Delete objects',
    object: () => ({ kind: 'delete' }),
    block: () => ({ remove: true }),
    objectAfter: () => null,
    blockAfter: () => null
  })

export const deleteObjects = (tabId: string, page: number, objects: PageObject[]): Promise<boolean> => deleteSelection(tabId, page, objects, [])

export const orderObjects = (tabId: string, page: number, objects: PageObject[], how: 'front' | 'forward' | 'backward' | 'back'): Promise<boolean> =>
  change(tabId, page, objects, [], { label: 'Arrange objects', object: () => ({ kind: 'order', how }) })

/** Changes how selected text blocks look (font, size, colour, alignment), as one step. */
export function formatBlocks(tabId: string, page: number, blocks: TextBlock[], patch: BlockPatch): Promise<boolean> {
  // Numbering runs on through the blocks in reading order.
  const starts = new Map<TextBlock, number>()
  let next = patch.listStart ?? 1
  for (const block of [...blocks].sort((a, b) => a.y - b.y || a.x - b.x)) {
    starts.set(block, next)
    next += Math.max(1, block.paragraphs.length)
  }
  return change(tabId, page, [], blocks, { label: 'Format text', block: (block) => (patch.list === 'number' ? { ...patch, listStart: starts.get(block) ?? 1 } : patch) })
}

/** The frame that holds a list of boxes. */
export function boundsOf(boxes: PageRect[]): Frame | null {
  if (boxes.length === 0) return null
  const left = Math.min(...boxes.map((box) => box.x))
  const top = Math.min(...boxes.map((box) => box.y))
  const right = Math.max(...boxes.map((box) => box.x + box.width))
  const bottom = Math.max(...boxes.map((box) => box.y + box.height))
  return { x: left, y: top, width: right - left, height: bottom - top, angle: 0 }
}

/** The box an object fills on the page (a turned picture's is the box round its corners). */
export const objectBox = (object: PageObject): PageRect =>
  object.angle !== 0 ? boundsAfter(object, compose(translate(object.x + object.width / 2, object.y + object.height / 2), compose(rotate(object.angle), translate(-(object.x + object.width / 2), -(object.y + object.height / 2))))) : object

/** The box of everything selected. A single turned picture keeps its own turn. */
export function selectionBox(objects: PageObject[], blocks: TextBlock[]): Frame | null {
  if (objects.length === 1 && blocks.length === 0) {
    const [only] = objects
    return { x: only.x, y: only.y, width: only.width, height: only.height, angle: only.angle }
  }
  const boxes: PageRect[] = [...objects.map(objectBox), ...blocks.map(blockBox)]
  return boundsOf(boxes)
}

/** Lines the selection up (or sizes or spaces it out), the item picked last being the one the others follow. */
export function arrangeSelection(tabId: string, how: Arrangement): Promise<boolean> {
  const selection = useObjectEdit.getState().selection
  const size = useWorkspace.getState().documents[tabId]?.pages[selection?.page ?? 0]
  if (!selection || selection.tabId !== tabId || !size) return Promise.resolve(false)
  type Item = { kind: 'object'; object: PageObject; box: PageRect } | { kind: 'block'; block: TextBlock; box: PageRect }
  const items: Item[] = [
    ...selection.objects.map((object): Item => ({ kind: 'object', object, box: objectBox(object) })),
    ...selection.blocks.map((block): Item => ({ kind: 'block', block, box: blockBox(block) }))
  ]
  if (items.length < 2) return Promise.resolve(false)
  const reference = (selection.blocks.length > 0 ? items[items.length - 1] : items[selection.objects.length - 1]).box
  const moved = arrange(items.map((item) => item.box), reference, size, how)
  const matrixOf = new Map<Item, Matrix>(items.map((item, index) => [item, frameTransform(item.box, moved[index])]))
  const itemOfObject = (object: PageObject): Matrix => matrixOf.get(items.find((item) => item.kind === 'object' && item.object === object)!)!
  const itemOfBlock = (block: TextBlock): Matrix => matrixOf.get(items.find((item) => item.kind === 'block' && item.block === block)!)!
  return change(tabId, selection.page, selection.objects, selection.blocks, {
    label: 'Arrange objects',
    object: (object) => ({ kind: 'transform', matrix: itemOfObject(object) }),
    block: (block, area) => patchForMap(block, area, itemOfBlock(block)),
    objectAfter: (object) => mapped(object, itemOfObject(object)),
    blockAfter: (block) => blockAfterMap(block, itemOfBlock(block))
  })
}

/** Flips the selected objects about the middle of the selection, or turns them a quarter either way. */
export function reshapeSelection(tabId: string, how: 'flip-horizontal' | 'flip-vertical' | 'turn-left' | 'turn-right'): Promise<boolean> {
  const selection = useObjectEdit.getState().selection
  if (!selection || selection.tabId !== tabId || selection.blocks.length > 0) return Promise.resolve(false)
  const frame = selectionBox(selection.objects, [])
  if (!frame) return Promise.resolve(false)
  const cx = frame.x + frame.width / 2
  const cy = frame.y + frame.height / 2
  const about = (m: Matrix): Matrix => compose(translate(cx, cy), compose(m, translate(-cx, -cy)))
  // Flipping a turned picture mirrors it across its own axis, not the page's.
  const own = (m: Matrix): Matrix => (frame.angle ? about(compose(rotate(frame.angle), compose(m, rotate(-frame.angle)))) : about(m))
  const matrix =
    how === 'flip-horizontal' ? own(scale(-1, 1)) : how === 'flip-vertical' ? own(scale(1, -1)) : about(rotate(how === 'turn-right' ? 90 : -90))
  const label = how.startsWith('flip') ? 'Flip objects' : 'Rotate objects'
  return transformObjects(tabId, selection.page, selection.objects, matrix, label)
}

/** Swaps a picture for another one (asked for), at the same place and as large as fits in the same box. */
export async function replaceImage(tabId: string): Promise<boolean> {
  const selection = useObjectEdit.getState().selection
  if (!selection || selection.tabId !== tabId || selection.objects.length !== 1 || selection.blocks.length > 0 || selection.objects[0].kind !== 'image') return false
  if (!guard(tabId, 'modify')) return false
  const [object] = selection.objects
  const files = await window.api.openImagesDialog()
  if (files.length === 0) return false
  useObjectEdit.setState({ busy: true })
  try {
    const picture = await preparePicture(files[0].data)
    const ratio = picture.width / picture.height
    const width = Math.min(object.width, object.height * ratio)
    const height = width / ratio
    const rect: PageRect = { x: object.x + (object.width - width) / 2, y: object.y + (object.height - height) / 2, width, height }
    const error = await runChange(tabId, 'Replace image', async (before, info) => {
      const added = await getEngine().addImage({ data: before, password: info.password }, { page: selection.page, rect, data: picture.data, format: picture.format })
      const result = await getEngine().editObjects({ data: added, password: info.password }, [{ page: selection.page, index: object.index, frame: { x: object.x, y: object.y, width: object.width, height: object.height }, op: { kind: 'delete' } }])
      return { data: result.data, password: info.password }
    })
    if (error) {
      failure(error, 'Couldn’t replace the image. Try again.')
      return false
    }
    useObjectEdit.setState({ selection: null, pending: { tabId, page: selection.page, targets: [{ ...object, ...rect, angle: 0 }], blocks: [] } })
    return true
  } catch (error) {
    failure(error instanceof Error ? error : new Error(String(error)), 'Couldn’t replace the image. Try again.')
    return false
  } finally {
    useObjectEdit.setState({ busy: false })
  }
}

// An edit belongs to one version of one document: when that document is closed, replaced or changed by Undo or Redo, the selection ends.
useWorkspace.subscribe((state) => {
  const { selection, busy } = useObjectEdit.getState()
  if (!selection || busy) return
  const info = state.documents[selection.tabId]
  if (!info || info.engineId !== selection.engineId) useObjectEdit.setState({ selection: null })
})
