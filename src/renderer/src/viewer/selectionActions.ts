import type { Rect } from '@embedpdf/models'
import { getEngine } from '../engine/pdfiumEngine'
import type { PageRect, TextBlock } from '../engine/types'
import { enterMode } from '../store/actions'
import { editArea, useTextEdit } from '../store/textedit'
import { useWorkspace } from '../store/workspace'
import { matchFamily, useFonts } from './textFonts'

// What the right-click menu on selected text can do beyond marking it up.

/** The block of text a point on a page falls in (or the nearest one within a few points). */
async function blockAt(tabId: string, page: number, point: { x: number; y: number }): Promise<{ block: TextBlock; blocks: TextBlock[] } | null> {
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return null
  const blocks = await getEngine().getTextBlocks(info.engineId, page)
  let best: TextBlock | null = null
  let bestDistance = Infinity
  for (const block of blocks) {
    const dx = Math.max(block.x - point.x, 0, point.x - (block.x + block.width))
    const dy = Math.max(block.y - point.y, 0, point.y - (block.y + block.height))
    const distance = Math.hypot(dx, dy)
    if (distance < bestDistance) {
      bestDistance = distance
      best = block
    }
  }
  return best && bestDistance <= 6 ? { block: best, blocks } : null
}

/** Switches to Edit mode with the block under a point open for editing. */
export async function editBlockAt(tabId: string, page: number, point: { x: number; y: number }): Promise<void> {
  const found = await blockAt(tabId, page, point)
  enterMode(tabId, 'edit', 'edit-text')
  if (!found) {
    useWorkspace.getState().notify('info', 'Click the text you want to change.')
    return
  }
  const size = useWorkspace.getState().documents[tabId]?.pages[page]
  useFonts.getState().load()
  useTextEdit.getState().begin(tabId, page, found.block, editArea(found.block, found.blocks, size?.width ?? 612))
}

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')

/** Puts the selected text on the clipboard with the font, size, weight and colour of the text it came from, as well as plain. */
export async function copyWithFormatting(tabId: string, page: number, point: { x: number; y: number }, text: string): Promise<boolean> {
  const found = await blockAt(tabId, page, point)
  const block = found?.block
  let html = escapeHtml(text)
  if (block) {
    const family = matchFamily(block.fontName, useFonts.getState().system).replace(/^(std|sys):/, '')
    const css = [
      `font-family:'${family === 'Times' ? 'Times New Roman' : family === 'Courier' ? 'Courier New' : family === 'Helvetica' ? 'Arial' : family}'`,
      `font-size:${Math.round(block.size * 10) / 10}pt`,
      `font-weight:${block.bold ? 'bold' : 'normal'}`,
      `font-style:${block.italic ? 'italic' : 'normal'}`,
      `color:#${block.color.toString(16).padStart(6, '0')}`
    ].join(';')
    html = `<span style="${css}">${html}</span>`
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
    return true
  } catch {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }
}

/** The smallest box around a page's selection rectangles, in displayed points. */
export function boxOf(rects: Rect[]): PageRect {
  const left = Math.min(...rects.map((r) => r.origin.x))
  const top = Math.min(...rects.map((r) => r.origin.y))
  const right = Math.max(...rects.map((r) => r.origin.x + r.size.width))
  const bottom = Math.max(...rects.map((r) => r.origin.y + r.size.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/** Saves the selected text as a text file the user names. */
export async function exportSelection(text: string): Promise<void> {
  await window.api.saveFile({ suggestedName: 'Selection.txt', data: new TextEncoder().encode(text) })
}

/** Looks the selected words up on the web (the browser opens a search; only the selected text is sent). */
export function lookUp(text: string): void {
  window.open(`https://www.bing.com/search?q=${encodeURIComponent(text.trim().slice(0, 100))}`, '_blank')
}
