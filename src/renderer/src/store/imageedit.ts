import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import type { PageRect } from '../engine/types'
import { enterMode } from './actions'
import { runChange } from './pages'
import { pushHistory } from './edits'
import { repaintPage } from './markup'
import { pageContentChanged } from './pageContent'
import { padBox, type DirtyBox } from '../viewer/paint'
import { useObjectEdit } from './objectedit'
import { guard } from './permissions'
import { useWorkspace } from './workspace'

// Pictures on a page in Edit mode: which one is selected, moving, resizing and deleting it, and adding a new one.

export interface SelectedImage {
  tabId: string
  page: number
  rect: PageRect
}

interface ImageEditStore {
  selected: SelectedImage | null
  /** A picture to select as soon as the page's pictures are read (the one just added). */
  /** A picture or shape just added, to be selected once the page has been read again; `near` finds it by its middle (a drawn shape's box is not exact). */
  pending: (SelectedImage & { near?: boolean }) | null
  busy: boolean
  select(image: SelectedImage | null): void
}

export const useImageEdit = create<ImageEditStore>((set) => ({
  selected: null,
  pending: null,
  busy: false,
  select: (selected) => set({ selected })
}))

/** True when two boxes are the same picture (the engine and the editor round differently). */
export const sameRect = (a: PageRect, b: PageRect, tolerance = 1.5): boolean =>
  Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance && Math.abs(a.width - b.width) <= tolerance && Math.abs(a.height - b.height) <= tolerance

/** The part of the page a picture covers however it is turned, with a margin. */
function pictureBox(rect: PageRect): DirtyBox {
  const reach = Math.hypot(rect.width, rect.height) / 2
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  return padBox({ x: cx - reach, y: cy - reach, width: 2 * reach, height: 2 * reach }, 6)
}

/** Moves, resizes or turns a picture on the open document itself, as one undo step. Resolves to false when it could not. */
async function movePictureLive(image: SelectedImage & { rect: PageRect & { angle?: number } }, to: PageRect & { angle?: number }): Promise<boolean> {
  const info = useWorkspace.getState().documents[image.tabId]
  if (!info) return false
  const from = { x: image.rect.x, y: image.rect.y, width: image.rect.width, height: image.rect.height }
  const forward = { page: image.page, from, to }
  const back = { page: image.page, from: { x: to.x, y: to.y, width: to.width, height: to.height }, to: { ...from, angle: image.rect.angle ?? 0 } }
  try {
    const result = await getEngine().editImagesLive(info.engineId, [forward])
    for (const note of result.notes) useWorkspace.getState().notify('warning', note)
    pushHistory(image.tabId, { kind: 'picture', page: image.page, label: 'Edit image', forward, back, box: unionPictureBox(image.rect, to) })
    pageContentChanged(info.engineId, image.page)
    repaintPage(image.tabId, image.page, unionPictureBox(image.rect, to))
    useImageEdit.setState({ selected: { ...image, rect: to } })
    return true
  } catch (error) {
    // The editor drew the picture where it was dropped; read the page again so it shows where the picture really is.
    pageContentChanged(info.engineId, image.page)
    useWorkspace.getState().notify('error', `Couldn’t change the image. Try again. (${(error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')})`)
    return false
  }
}

function unionPictureBox(a: PageRect, b: PageRect): DirtyBox {
  const first = pictureBox(a)
  const second = pictureBox(b)
  const x = Math.min(first.x, second.x)
  const y = Math.min(first.y, second.y)
  return { x, y, width: Math.max(first.x + first.width, second.x + second.width) - x, height: Math.max(first.y + first.height, second.y + second.height) - y }
}

/** Moves or resizes (`to`) or deletes (null) a picture, as one undo step. */
export async function editPicture(image: SelectedImage, to: (PageRect & { angle?: number }) | null): Promise<boolean> {
  if (!guard(image.tabId, 'modify')) return false
  const info = useWorkspace.getState().documents[image.tabId]
  // A move, resize or turn is made on the open document itself (taking a picture off needs its pixels back for undo, so that rebuilds the file).
  if (to && info && !info.rotated[image.page]) return movePictureLive(image as SelectedImage & { rect: PageRect & { angle?: number } }, to)
  useImageEdit.setState({ busy: true })
  let notes: string[] = []
  try {
    const error = await runChange(image.tabId, to ? 'Edit image' : 'Delete image', async (before, info) => {
      const result = await getEngine().editImages({ data: before, password: info.password }, [{ page: image.page, from: image.rect, to }])
      notes = result.notes
      return { data: result.data, password: info.password }
    })
    if (error) {
      useWorkspace.getState().notify('error', `Couldn’t change the image. Try again. (${error.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')})`)
      return false
    }
    for (const note of notes) useWorkspace.getState().notify('warning', note)
    useImageEdit.setState({ selected: to ? { ...image, rect: to } : null })
    return true
  } finally {
    useImageEdit.setState({ busy: false })
  }
}

const PNG = [0x89, 0x50, 0x4e, 0x47]
const JPEG = [0xff, 0xd8]
const startsWith = (bytes: Uint8Array, signature: number[]): boolean => signature.every((value, index) => bytes[index] === value)

/** PNG and JPEG go in as they are; any other picture Chromium can read is converted to PNG. */
export async function preparePicture(bytes: Uint8Array): Promise<{ data: ArrayBuffer; format: 'png' | 'jpg'; width: number; height: number }> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]))
  try {
    if (startsWith(bytes, PNG) || startsWith(bytes, JPEG)) {
      return { data: bytes.slice().buffer, format: startsWith(bytes, JPEG) ? 'jpg' : 'png', width: bitmap.width, height: bitmap.height }
    }
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('This image couldn’t be processed. Try a PNG or JPEG file.')
    return { data: await blob.arrayBuffer(), format: 'png', width: bitmap.width, height: bitmap.height }
  } finally {
    bitmap.close()
  }
}

/** Asks for a picture and puts it in the middle of the page being read, at a size that fits, selected so it can be adjusted. */
export async function addPicture(tabId: string): Promise<void> {
  if (!guard(tabId, 'modify')) return
  const files = await window.api.openImagesDialog()
  if (files.length > 0) await addPictureFile(tabId, files[0])
}

/** Puts a picture file on the page being read. */
export async function addPictureFile(tabId: string, file: { name: string; data: Uint8Array }): Promise<void> {
  const workspace = useWorkspace.getState()
  const info = workspace.documents[tabId]
  const view = workspace.views[tabId]
  if (!info || !view || !guard(tabId, 'modify')) return
  try {
    const picture = await preparePicture(file.data)
    const page = Math.min(view.currentPage, info.pageCount - 1)
    const size = info.pages[page]
    // 96 pixels to the inch, shrunk to at most 45% of the page's width and height.
    const natural = { width: picture.width * 0.75, height: picture.height * 0.75 }
    const fit = Math.min(1, (size.width * 0.45) / natural.width, (size.height * 0.45) / natural.height)
    const width = Math.max(8, natural.width * fit)
    const height = Math.max(8, natural.height * fit)
    const rect: PageRect = { x: (size.width - width) / 2, y: (size.height - height) / 2, width, height }

    const error = await runChange(tabId, 'Add image', async (before, current) => ({
      data: await getEngine().addImage({ data: before, password: current.password }, { page, rect, data: picture.data, format: picture.format }),
      password: current.password
    }))
    if (error) {
      workspace.notify('error', `Couldn’t add the image. Try again. (${error.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')})`)
      return
    }
    enterMode(tabId, 'edit', 'edit-text')
    useObjectEdit.setState({ pending: { tabId, page, targets: [{ index: -1, kind: 'image', ...rect, angle: 0, filled: true, stroked: false, fill: null, stroke: null, strokeWidth: 0, tagged: false }], blocks: [] } })
  } catch (error) {
    workspace.notify('error', `Couldn’t read ${file.name}. Make sure it’s a supported image and try again.`)
  }
}
