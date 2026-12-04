import type { PageSize } from '../engine/types'

/** CSS pixels per PDF point at 100% zoom (96 dpi screen, 72 points per inch). */
export const CSS_PX_PER_POINT = 96 / 72
// Pages get room: wider gutters at the edges and between pages.
export const PAGE_GAP = 16
export const PAGE_PADDING = 24

export type PageArrangement = 'single' | 'two'
export type ViewTurn = 0 | 90 | 180 | 270

export interface PageLayout {
  /** offsets[i] is the top of item i; offsets[n] is the total height. */
  offsets: number[]
  heights: number[]
  widths: number[]
  total: number
  /** For pages shown side by side: the top of each page's row, the row's first and last page, its width, and the page's place in it. */
  rowTop?: number[]
  rowStart?: number[]
  rowEnd?: number[]
  rowWidths?: number[]
  lefts?: number[]
  /** The widest row. */
  contentWidth?: number
}

export interface LayoutOptions {
  arrangement: PageArrangement
  /** Two-page view: the first page stands alone, like a book's cover. */
  cover: boolean
  /** The view is turned this many degrees clockwise (the file is not changed). */
  turn: ViewTurn
}

const SINGLE: LayoutOptions = { arrangement: 'single', cover: false, turn: 0 }

/** A page's size as it is shown, after the view is turned. */
export const shown = (page: PageSize, turn: ViewTurn): { width: number; height: number } =>
  turn === 90 || turn === 270 ? { width: page.height, height: page.width } : { width: page.width, height: page.height }

/** The pages that share a row: one each, or two (the first alone when there is a cover). */
export function rowsOf(count: number, options: LayoutOptions): number[][] {
  const rows: number[][] = []
  let index = 0
  if (options.arrangement === 'two' && options.cover && count > 0) {
    rows.push([0])
    index = 1
  }
  const perRow = options.arrangement === 'two' ? 2 : 1
  for (; index < count; index += perRow) rows.push(Array.from({ length: Math.min(perRow, count - index) }, (_, i) => index + i))
  return rows
}

/** The widest and tallest row, in points (the gap between pages not included), for the zoom modes that fit them. */
export function rowExtent(pages: PageSize[], options: LayoutOptions): { width: number; height: number; columns: number } {
  let width = 1
  let height = 1
  let columns = 1
  for (const row of rowsOf(pages.length, options)) {
    const sizes = row.map((index) => shown(pages[index], options.turn))
    width = Math.max(width, sizes.reduce((sum, size) => sum + size.width, 0))
    height = Math.max(height, ...sizes.map((size) => size.height))
    columns = Math.max(columns, row.length)
  }
  return { width, height, columns }
}

export function computeLayout(pages: PageSize[], scale: number, options: LayoutOptions = SINGLE): PageLayout {
  const count = pages.length
  const offsets = new Array<number>(count + 1).fill(0)
  const heights = new Array<number>(count).fill(0)
  const widths = new Array<number>(count).fill(0)
  const rowTop = new Array<number>(count).fill(0)
  const rowStart = new Array<number>(count).fill(0)
  const rowEnd = new Array<number>(count).fill(0)
  const rowWidths = new Array<number>(count).fill(0)
  const lefts = new Array<number>(count).fill(0)
  let contentWidth = 0
  let y = PAGE_PADDING
  const rows = rowsOf(count, options)
  for (const row of rows) {
    const sizes = row.map((index) => shown(pages[index], options.turn))
    const rowHeight = Math.max(...sizes.map((size) => size.height * scale))
    const rowWidth = sizes.reduce((sum, size) => sum + size.width * scale, 0) + PAGE_GAP * (row.length - 1)
    contentWidth = Math.max(contentWidth, rowWidth)
    let x = 0
    row.forEach((index, place) => {
      const height = sizes[place].height * scale
      const width = sizes[place].width * scale
      heights[index] = height
      widths[index] = width
      offsets[index] = y + (rowHeight - height) / 2
      rowTop[index] = y
      rowStart[index] = row[0]
      rowEnd[index] = row[row.length - 1]
      rowWidths[index] = rowWidth
      lefts[index] = x
      x += width + PAGE_GAP
    })
    y += rowHeight + PAGE_GAP
  }
  offsets[count] = y - PAGE_GAP + PAGE_PADDING
  return { offsets, heights, widths, total: offsets[count], rowTop, rowStart, rowEnd, rowWidths, lefts, contentWidth }
}

/** Index of the page whose row's vertical span (including the gap below) contains `y`; the first page of a row of two. */
export function pageAt(layout: PageLayout, y: number): number {
  const count = layout.heights.length
  const tops = layout.rowTop ?? layout.offsets
  let low = 0
  let high = count - 1
  while (low < high) {
    const mid = (low + high + 1) >> 1
    if (tops[mid] <= y) low = mid
    else high = mid - 1
  }
  return layout.rowStart ? layout.rowStart[low] : low
}

export function visibleRange(layout: PageLayout, top: number, height: number, overscan: number): [number, number] {
  const count = layout.heights.length
  if (count === 0) return [0, -1]
  const first = pageAt(layout, Math.max(0, top - overscan))
  const last = pageAt(layout, top + height + overscan)
  return [first, layout.rowEnd ? layout.rowEnd[last] : last]
}

/** Where a point of a page (CSS pixels from its unturned top left) appears within the page's shown box, for a turned view. */
export function toShown(turn: ViewTurn, x: number, y: number, width: number, height: number): { x: number; y: number } {
  switch (turn) {
    case 90:
      return { x: height - y, y: x }
    case 180:
      return { x: width - x, y: height - y }
    case 270:
      return { x: y, y: width - x }
    default:
      return { x, y }
  }
}

/** The reverse of `toShown`: a point in the shown box, back to the page's own directions. */
export function fromShown(turn: ViewTurn, x: number, y: number, width: number, height: number): { x: number; y: number } {
  switch (turn) {
    case 90:
      return { x: y, y: height - x }
    case 180:
      return { x: width - x, y: height - y }
    case 270:
      return { x: width - y, y: x }
    default:
      return { x, y }
  }
}

/** The CSS transform that turns a page frame (unturned width and height in pixels) so it fills its shown box, with origin 0 0. */
export function turnTransform(turn: ViewTurn, width: number, height: number): string | undefined {
  switch (turn) {
    case 90:
      return `translate(${height}px, 0) rotate(90deg)`
    case 180:
      return `translate(${width}px, ${height}px) rotate(180deg)`
    case 270:
      return `translate(0, ${width}px) rotate(270deg)`
    default:
      return undefined
  }
}
