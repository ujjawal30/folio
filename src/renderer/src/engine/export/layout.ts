// Turning the positioned words of a PDF page into something that can be reflowed: lines,
// paragraphs, headings, tables and columns. This is a best-effort reconstruction (a PDF stores
// where each letter goes, not what a paragraph or a table is), so it is built from simple,
// predictable rules rather than anything clever. Coordinates are points from the top-left.

export interface ContentWord {
  text: string
  x: number
  y: number
  width: number
  height: number
  /** Font size in points. */
  size: number
  bold: boolean
  italic: boolean
  /** 0xRRGGBB */
  color: number
  /** Font family without subset prefix or style suffix, such as "Arial"; '' if unknown. */
  family: string
}

export interface ContentImage {
  x: number
  y: number
  width: number
  height: number
  /** PNG bytes. */
  png: Uint8Array
  pixelWidth: number
  pixelHeight: number
}

export interface PageContent {
  index: number
  width: number
  height: number
  words: ContentWord[]
  images: ContentImage[]
}

export interface Run {
  text: string
  size: number
  bold: boolean
  italic: boolean
  color: number
  family: string
}

export interface Line {
  words: ContentWord[]
  x: number
  y: number
  width: number
  height: number
  size: number
  runs: Run[]
  text: string
}

export interface Paragraph {
  kind: 'paragraph'
  runs: Run[]
  text: string
  align: 'left' | 'center' | 'right'
  /** 0 for body text, 1 to 3 for headings. */
  heading: 0 | 1 | 2 | 3
  x: number
  y: number
  width: number
  height: number
  size: number
  /** Gap above the paragraph in points. */
  spaceBefore: number
  lines: Line[]
}

export interface Table {
  kind: 'table'
  rows: string[][]
  /** Left edge and width of each column in points. */
  columns: { x: number; width: number }[]
  x: number
  y: number
  width: number
  height: number
}

export interface Picture {
  kind: 'image'
  image: ContentImage
  x: number
  y: number
  width: number
  height: number
}

export type Block = Paragraph | Table | Picture

const sameStyle = (a: Run, b: ContentWord | Run): boolean =>
  a.bold === b.bold && a.italic === b.italic && a.color === b.color && Math.abs(a.size - b.size) < 0.6 && a.family === b.family

// --- Lines ------------------------------------------------------------------

function toRuns(words: ContentWord[]): Run[] {
  const runs: Run[] = []
  words.forEach((word, index) => {
    const separator = index > 0 ? ' ' : ''
    const last = runs[runs.length - 1]
    if (last && sameStyle(last, word)) {
      last.text += separator + word.text
    } else {
      if (last && separator) last.text += separator
      runs.push({ text: word.text, size: word.size, bold: word.bold, italic: word.italic, color: word.color, family: word.family })
    }
  })
  return runs
}

function makeLine(words: ContentWord[]): Line {
  const sorted = [...words].sort((a, b) => a.x - b.x)
  const left = Math.min(...sorted.map((w) => w.x))
  const right = Math.max(...sorted.map((w) => w.x + w.width))
  const top = Math.min(...sorted.map((w) => w.y))
  const bottom = Math.max(...sorted.map((w) => w.y + w.height))
  // The size most of the letters are set in, so one big initial does not make the line a heading.
  const weight = new Map<number, number>()
  for (const word of sorted) {
    const key = Math.round(word.size * 2) / 2
    weight.set(key, (weight.get(key) ?? 0) + word.text.length)
  }
  const size = [...weight.entries()].sort((a, b) => b[1] - a[1])[0][0]
  const runs = toRuns(sorted)
  return { words: sorted, x: left, y: top, width: right - left, height: bottom - top, size, runs, text: runs.map((r) => r.text).join('') }
}

/** Groups words that sit on the same baseline into lines, top to bottom. */
export function buildLines(words: ContentWord[]): Line[] {
  const ordered = [...words].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2) || a.x - b.x)
  const groups: { words: ContentWord[]; top: number; bottom: number }[] = []
  for (const word of ordered) {
    const top = word.y
    const bottom = word.y + word.height
    let best: (typeof groups)[number] | undefined
    let bestOverlap = 0
    // Only the most recent few lines can match, since the words are sorted by height.
    for (let i = groups.length - 1; i >= 0 && i >= groups.length - 4; i--) {
      const overlap = Math.min(bottom, groups[i].bottom) - Math.max(top, groups[i].top)
      if (overlap > bestOverlap) {
        best = groups[i]
        bestOverlap = overlap
      }
    }
    const smaller = Math.min(word.height, best ? best.bottom - best.top : word.height)
    if (best && bestOverlap > 0.5 * smaller) {
      best.words.push(word)
      best.top = Math.min(best.top, top)
      best.bottom = Math.max(best.bottom, bottom)
    } else {
      groups.push({ words: [word], top, bottom })
    }
  }
  return groups.map((group) => makeLine(group.words)).sort((a, b) => a.y - b.y)
}

// --- Tables -----------------------------------------------------------------

interface Cell {
  text: string
  x: number
  right: number
}

function cellsOf(line: Line): Cell[] {
  const threshold = Math.max(line.size * 2, 18)
  const cells: Cell[] = []
  let current: ContentWord[] = []
  const flush = (): void => {
    if (current.length === 0) return
    cells.push({
      text: current.map((word) => word.text).join(' '),
      x: current[0].x,
      right: current[current.length - 1].x + current[current.length - 1].width
    })
    current = []
  }
  for (const word of line.words) {
    const previous = current[current.length - 1]
    if (previous && word.x - (previous.x + previous.width) > threshold) flush()
    current.push(word)
  }
  flush()
  return cells
}

/**
 * Finds runs of consecutive lines that break into the same few columns. A run of at least three
 * lines with two or more cells each, whose cells line up, is a table.
 */
export function detectTables(lines: Line[]): { table: Table; lines: Set<Line> }[] {
  const found: { table: Table; lines: Set<Line> }[] = []
  const cells = lines.map(cellsOf)
  let start = 0
  while (start < lines.length) {
    if (cells[start].length < 2) {
      start++
      continue
    }
    let end = start
    while (
      end + 1 < lines.length &&
      cells[end + 1].length >= 2 &&
      lines[end + 1].y - (lines[end].y + lines[end].height) < Math.max(lines[end].size * 1.2, 8)
    ) {
      end++
    }
    if (end - start + 1 >= 3) {
      const rows = cells.slice(start, end + 1)
      // Columns are the stretches of the page that cells of any row cover.
      const spans = rows.flat().map((cell) => [cell.x, cell.right] as [number, number]).sort((a, b) => a[0] - b[0])
      const columns: { x: number; right: number }[] = []
      for (const [x, right] of spans) {
        const last = columns[columns.length - 1]
        if (last && x < last.right - 1) last.right = Math.max(last.right, right)
        else columns.push({ x, right })
      }
      // Most rows should have a cell in most columns, or this is just text with some wide gaps.
      const filled = rows.reduce((total, row) => total + row.length, 0) / (rows.length * columns.length)
      // Cells of running prose mean columns of text, not a table.
      const cellCount = rows.reduce((total, row) => total + row.length, 0)
      const averageLength = rows.flat().reduce((total, cell) => total + cell.text.length, 0) / Math.max(1, cellCount)
      if (columns.length >= 2 && columns.length <= 24 && filled >= 0.6 && averageLength <= 38) {
        const grid = rows.map((row) => {
          const out: string[] = columns.map(() => '')
          for (const cell of row) {
            const index = columns.findIndex((column) => cell.x < column.right + 0.5 && cell.right > column.x - 0.5)
            out[Math.max(0, index)] = out[Math.max(0, index)] ? `${out[Math.max(0, index)]} ${cell.text}` : cell.text
          }
          return out
        })
        const run = lines.slice(start, end + 1)
        const left = Math.min(...run.map((l) => l.x))
        const right = Math.max(...run.map((l) => l.x + l.width))
        const top = run[0].y
        const bottom = run[run.length - 1].y + run[run.length - 1].height
        found.push({
          table: {
            kind: 'table',
            rows: grid,
            columns: columns.map((column) => ({ x: column.x, width: column.right - column.x })),
            x: left,
            y: top,
            width: right - left,
            height: bottom - top
          },
          lines: new Set(run)
        })
      }
    }
    start = end + 1
  }
  return found
}

// --- Columns ----------------------------------------------------------------

/**
 * Looks for an empty vertical band in the middle of the page that most text stays out of,
 * which means the page is set in two columns. Returns the band, or null.
 */
function findGutter(lines: Line[], pageWidth: number): { from: number; to: number } | null {
  const words = lines.flatMap((line) => line.words)
  if (words.length < 40) return null
  const start = Math.floor(pageWidth * 0.2)
  const end = Math.ceil(pageWidth * 0.8)
  const cover = new Array<number>(end - start + 1).fill(0)
  for (const word of words) {
    const from = Math.max(start, Math.floor(word.x))
    const to = Math.min(end, Math.ceil(word.x + word.width))
    for (let x = from; x <= to; x++) cover[x - start]++
  }
  const limit = words.length * 0.03
  let best: { from: number; to: number } | null = null
  for (let x = 0; x < cover.length; ) {
    if (cover[x] > limit) {
      x++
      continue
    }
    let to = x
    while (to + 1 < cover.length && cover[to + 1] <= limit) to++
    const width = to - x + 1
    const middle = start + (x + to) / 2
    if (width >= 9 && (!best || width > best.to - best.from + 1 || Math.abs(middle - pageWidth / 2) < 1)) {
      best = { from: start + x, to: start + to }
    }
    x = to + 1
  }
  if (!best) return null
  const gutter = best
  const left = words.filter((word) => word.x + word.width <= gutter.from + 1).length
  const right = words.filter((word) => word.x >= gutter.to - 1).length
  return left >= words.length * 0.2 && right >= words.length * 0.2 ? gutter : null
}

/** Puts lines into reading order: down the left column, then the right, with full-width lines in place. */
export function readingOrder(lines: Line[], pageWidth: number): Line[] {
  const gutter = findGutter(lines, pageWidth)
  if (!gutter) return lines
  const mid = (gutter.from + gutter.to) / 2
  type Piece = { line: Line; side: 'full' | 'left' | 'right' }
  const pieces: Piece[] = []
  for (const line of lines) {
    const left = line.words.filter((word) => word.x + word.width / 2 < mid)
    const right = line.words.filter((word) => word.x + word.width / 2 >= mid)
    const crosses = line.words.some((word) => word.x < gutter.from && word.x + word.width > gutter.to)
    if (left.length > 0 && right.length > 0 && !crosses) {
      pieces.push({ line: makeLine(left), side: 'left' }, { line: makeLine(right), side: 'right' })
    } else if (crosses || (left.length > 0 && right.length > 0)) {
      pieces.push({ line, side: 'full' })
    } else {
      pieces.push({ line, side: left.length > 0 ? 'left' : 'right' })
    }
  }
  const ordered: Line[] = []
  let leftColumn: Line[] = []
  let rightColumn: Line[] = []
  const flush = (): void => {
    ordered.push(...leftColumn, ...rightColumn)
    leftColumn = []
    rightColumn = []
  }
  for (const piece of pieces) {
    if (piece.side === 'full') {
      flush()
      ordered.push(piece.line)
    } else if (piece.side === 'left') leftColumn.push(piece.line)
    else rightColumn.push(piece.line)
  }
  flush()
  return ordered
}

// --- Paragraphs -------------------------------------------------------------

const BULLET = /^([•◦▪■●○‣·\-–—*]|\d{1,3}[.)]|[a-zA-Z][.)])\s/

/** The type size most of a document's text is set in. */
export function bodySizeOf(pages: PageContent[]): number {
  const weight = new Map<number, number>()
  for (const page of pages) {
    for (const word of page.words) {
      const key = Math.round(word.size * 2) / 2
      weight.set(key, (weight.get(key) ?? 0) + word.text.length)
    }
  }
  const best = [...weight.entries()].sort((a, b) => b[1] - a[1])[0]
  return best ? best[0] : 11
}

export function buildParagraphs(lines: Line[], pageWidth: number, bodySize: number): Paragraph[] {
  const paragraphs: Paragraph[] = []
  let current: Line[] = []
  let previous: Line | null = null
  const flush = (): void => {
    if (current.length === 0) return
    const first = current[0]
    const left = Math.min(...current.map((l) => l.x))
    const right = Math.max(...current.map((l) => l.x + l.width))
    const runs: Run[] = []
    current.forEach((line, index) => {
      line.runs.forEach((run, runIndex) => {
        const text = runIndex === 0 && index > 0 ? ` ${run.text}` : run.text
        const last = runs[runs.length - 1]
        if (last && sameStyle(last, run)) last.text += text
        else runs.push({ ...run, text })
      })
    })
    // A line ending in a hyphen continues in the next one.
    for (const run of runs) run.text = run.text.replace(/(\w)- (?=[a-z])/g, '$1')
    const text = runs.map((r) => r.text).join('')
    const size = first.size
    const centre = (left + right) / 2
    const heading: 0 | 1 | 2 | 3 =
      current.length <= 3 && size >= bodySize * 1.6 ? 1 : current.length <= 3 && size >= bodySize * 1.3 ? 2 : current.length <= 2 && size >= bodySize * 1.12 && runs.every((r) => r.bold) ? 3 : 0
    paragraphs.push({
      kind: 'paragraph',
      runs,
      text,
      align: Math.abs(centre - pageWidth / 2) < pageWidth * 0.03 && left > pageWidth * 0.15 ? 'center' : 'left',
      heading,
      x: left,
      y: first.y,
      width: right - left,
      height: current[current.length - 1].y + current[current.length - 1].height - first.y,
      size,
      spaceBefore: 0,
      lines: current
    })
    current = []
  }

  for (const line of lines) {
    if (previous) {
      const gap = line.y - (previous.y + previous.height)
      const lead = Math.max(previous.size, line.size)
      const jumpedBack = line.y < previous.y - 1
      const indented = Math.abs(line.x - previous.x) > lead * 1.2
      const sizeChange = Math.abs(line.size - previous.size) > 1.2
      const bullet = BULLET.test(line.text)
      // A line that stopped well short of the right edge ends its paragraph.
      const shortLine = previous.width < (current[0].width > 0 ? Math.max(...current.map((l) => l.width)) * 0.6 : 0) && current.length > 1
      if (jumpedBack || gap > lead * 0.55 || indented || sizeChange || bullet || shortLine) flush()
    }
    current.push(line)
    previous = line
  }
  flush()
  paragraphs.forEach((paragraph, index) => {
    if (index === 0) return
    const before = paragraphs[index - 1]
    paragraph.spaceBefore = Math.max(0, Math.min(36, paragraph.y - (before.y + before.height)))
  })
  return paragraphs
}

// --- A whole page -----------------------------------------------------------

/** Analyses a page into paragraphs, tables and pictures in reading order. */
export function analyzePage(page: PageContent, bodySize: number, includeImages: boolean): Block[] {
  const lines = buildLines(page.words)
  const tables = detectTables(lines)
  const inTable = new Set<Line>(tables.flatMap((entry) => [...entry.lines]))
  const rest = lines.filter((line) => !inTable.has(line))
  const paragraphs = buildParagraphs(readingOrder(rest, page.width), page.width, bodySize)

  const extras: (Table | Picture)[] = tables.map((entry) => entry.table)
  if (includeImages) {
    for (const image of page.images) {
      extras.push({ kind: 'image', image, x: image.x, y: image.y, width: image.width, height: image.height })
    }
  }
  extras.sort((a, b) => a.y - b.y)

  // Tables and pictures go in before the first paragraph that starts below them.
  const blocks: Block[] = []
  let next = 0
  for (const paragraph of paragraphs) {
    while (next < extras.length && extras[next].y < paragraph.y) blocks.push(extras[next++])
    blocks.push(paragraph)
  }
  while (next < extras.length) blocks.push(extras[next++])
  return blocks
}

/** A font name such as "ABCDEF+Arial-BoldMT" as the family "Arial". */
export function familyOf(fontName: string): string {
  const withoutSubset = fontName.replace(/^[A-Z]{6}\+/, '')
  const base = withoutSubset.split(/[-,]/)[0].replace(/(MT|PS)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
  return base.length > 1 ? base : ''
}
