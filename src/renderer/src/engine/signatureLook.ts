import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFContext, type PDFDocument } from 'pdf-lib'
import type { SignatureHint } from '@shared/ipc'
import { parsePdfDate } from '@shared/pdfDate'
import type { SignatureLook } from './types'

// Acrobat builds a signature's appearance in five layers and, each time a document is opened, paints the
// validity mark (layer n1: a "?" in the file, marked `% DSUnknown`) and the status text (layer n4: "Signature
// Not Verified" in the file) afresh for what it finds. The file keeps the "unknown" versions. To show what
// Acrobat shows, the viewer needs the pieces: where the mark and the label sit, and the signature text that
// stays. This reads them, and gives up (null for the field) on any appearance that holds more than that,
// such as a picture, so that such a signature is shown exactly as the file draws it.

type Matrix = [number, number, number, number, number, number]
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** The transform that does `first`, then `second` (row-vector convention, as in PDF). */
const then = (first: Matrix, second: Matrix): Matrix => [
  first[0] * second[0] + first[1] * second[2],
  first[0] * second[1] + first[1] * second[3],
  first[2] * second[0] + first[3] * second[2],
  first[2] * second[1] + first[3] * second[3],
  first[4] * second[0] + first[5] * second[2] + second[4],
  first[4] * second[1] + first[5] * second[3] + second[5]
]

type Token = { kind: 'num'; value: number } | { kind: 'name'; value: string } | { kind: 'str'; value: string } | { kind: 'op'; value: string }

const DELIMITERS = '()<>[]{}/%'
const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (/\s/.test(c)) {
      i++
    } else if (c === '%') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++
    } else if (c === '(') {
      let depth = 1
      let value = ''
      i++
      while (i < text.length && depth > 0) {
        const d = text[i++]
        if (d === '\\') {
          const e = text[i++]
          if (e >= '0' && e <= '7') {
            let octal = e
            while (octal.length < 3 && text[i] >= '0' && text[i] <= '7') octal += text[i++]
            value += String.fromCharCode(parseInt(octal, 8) & 255)
          } else value += ESCAPES[e] ?? e
        } else if (d === '(') {
          depth++
          value += d
        } else if (d === ')') {
          if (--depth > 0) value += d
        } else value += d
      }
      tokens.push({ kind: 'str', value })
    } else if (c === '<' && text[i + 1] !== '<') {
      const end = text.indexOf('>', i)
      const hex = text.slice(i + 1, end < 0 ? text.length : end).replace(/\s/g, '')
      let value = ''
      for (let k = 0; k < hex.length; k += 2) value += String.fromCharCode(parseInt(hex.slice(k, k + 2).padEnd(2, '0'), 16))
      tokens.push({ kind: 'str', value })
      i = end < 0 ? text.length : end + 1
    } else if (c === '[' || c === ']') {
      tokens.push({ kind: 'op', value: c })
      i++
    } else {
      const start = i++
      if (c === '/') {
        while (i < text.length && !/\s/.test(text[i]) && !DELIMITERS.includes(text[i])) i++
        tokens.push({ kind: 'name', value: text.slice(start + 1, i) })
      } else {
        while (i < text.length && !/\s/.test(text[i]) && !DELIMITERS.includes(text[i])) i++
        const word = text.slice(start, i)
        tokens.push(/^[-+]?(\d+\.?\d*|\.\d+)$/.test(word) ? { kind: 'num', value: Number(word) } : { kind: 'op', value: word })
      }
    }
  }
  return tokens
}

interface Leaf {
  content: string
  bbox: [number, number, number, number]
  matrix: Matrix
}

function decode(stream: PDFStream): string {
  const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents()
  return new TextDecoder('latin1').decode(bytes)
}

const numbers = (value: unknown, count: number): number[] | null => {
  if (!(value instanceof PDFArray) || value.size() < count) return null
  const found = value.asArray().slice(0, count).map((item) => (item instanceof PDFNumber ? item.asNumber() : NaN))
  return found.some(Number.isNaN) ? null : found
}

const CALL = /q\s+((?:[-+]?[\d.]+\s+){6})cm\s+\/([^\s/<>[\]()]+)\s+Do\s+Q/g

/** Splits a layered appearance into its drawing layers, each with the transform that places it in the outer box. */
function collect(context: PDFContext, form: PDFStream, ctm: Matrix, leaves: Leaf[], depth: number): void {
  const matrix = then((numbers(form.dict.get(PDFName.of('Matrix')), 6) as Matrix | null) ?? IDENTITY, ctm)
  const content = decode(form)
  const calls = [...content.matchAll(CALL)]
  const rest = content.replace(CALL, '').replace(/%[^\r\n]*/g, '').trim()
  const xobjects = form.dict.lookupMaybe(PDFName.of('Resources'), PDFDict)?.lookupMaybe(PDFName.of('XObject'), PDFDict)
  if (calls.length > 0 && rest === '' && xobjects && depth < 4) {
    for (const call of calls) {
      const child = xobjects.lookup(PDFName.of(call[2]))
      if (!(child instanceof PDFStream)) continue
      const placement = call[1].trim().split(/\s+/).map(Number) as Matrix
      collect(context, child, then(placement, matrix), leaves, depth + 1)
    }
    return
  }
  leaves.push({ content, bbox: (numbers(form.dict.get(PDFName.of('BBox')), 4) as Leaf['bbox'] | null) ?? [0, 0, 0, 0], matrix })
}

interface Run {
  x: number
  y: number
  size: number
  text: string
}

const TEXT_OPERATORS = new Set(['BT', 'ET', 'Tf', 'Tm', 'Td', 'TD', 'Tj', 'TJ', '[', ']', 'g', 'rg', 'k', 'q', 'Q'])

/** The text a layer shows, positioned in the outer box; null if the layer draws anything but text. */
function textRuns(content: string, matrix: Matrix): Run[] | null {
  const tokens = tokenize(content)
  if (tokens.some((token) => token.kind === 'op' && !TEXT_OPERATORS.has(token.value))) return null
  const runs: Run[] = []
  let size = 0
  let at: [number, number] = [0, 0]
  let operands: Token[] = []
  let pending = ''
  let inArray = false
  for (const token of tokens) {
    if (token.kind !== 'op') {
      if (token.kind === 'str' && inArray) pending += token.value
      else operands.push(token)
      continue
    }
    const nums = operands.filter((operand): operand is Token & { kind: 'num' } => operand.kind === 'num').map((operand) => operand.value)
    switch (token.value) {
      case '[':
        inArray = true
        pending = ''
        continue
      case ']':
        inArray = false
        operands.push({ kind: 'str', value: pending })
        continue
      case 'Tf':
        size = nums[0] ?? size
        break
      case 'Tm':
        if (nums.length >= 6) at = [nums[4], nums[5]]
        break
      case 'Td':
      case 'TD':
        if (nums.length >= 2) at = [at[0] + nums[0], at[1] + nums[1]]
        break
      case 'Tj':
      case 'TJ': {
        const shown = operands.find((operand) => operand.kind === 'str')
        if (shown && shown.kind === 'str' && shown.value.trim() !== '') {
          runs.push({
            x: at[0] * matrix[0] + at[1] * matrix[2] + matrix[4],
            y: at[0] * matrix[1] + at[1] * matrix[3] + matrix[5],
            size: size * Math.abs(matrix[3]),
            text: shown.value
          })
        }
        break
      }
    }
    operands = []
  }
  return runs
}

/** The text a dictionary holds under a key, decoded, or empty. */
function textOf(dict: PDFDict, key: string): string {
  const value = dict.lookup(PDFName.of(key))
  return value && 'decodeText' in value ? (value as { decodeText(): string }).decodeText() : ''
}

export function readSignatureLooks(doc: PDFDocument, why: string[] = []): SignatureLook[] {
  return readSignatureFields(doc, why).looks
}

/**
 * Every signed field's texts (what the signature says about itself: its date, reason, place) and, for the fields whose
 * appearance this app knows how to redraw, where the validity mark, status label and signature text sit.
 */
export function readSignatureFields(doc: PDFDocument, why: string[] = []): { looks: SignatureLook[]; hints: SignatureHint[] } {
  const { context } = doc
  const looks: SignatureLook[] = []
  const hints: SignatureHint[] = []
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue
    const signature = object.lookup(PDFName.of('V'))
    if (object.lookup(PDFName.of('FT'))?.toString() !== '/Sig' || !(signature instanceof PDFDict)) continue
    hints.push({
      fieldObjectId: ref instanceof PDFRef ? ref.objectNumber : -1,
      fieldName: textOf(object, 'T'),
      signedAt: parsePdfDate(textOf(signature, 'M'))?.toISOString() ?? '',
      reason: textOf(signature, 'Reason'),
      location: textOf(signature, 'Location')
    })
    const normal = object.lookupMaybe(PDFName.of('AP'), PDFDict)?.lookup(PDFName.of('N'))
    if (!(normal instanceof PDFStream)) {
      why.push(`field ${ref.toString()}: no appearance stream`)
      continue
    }

    const leaves: Leaf[] = []
    collect(context, normal, IDENTITY, leaves, 0)
    const box = numbers(normal.dict.get(PDFName.of('BBox')), 4) as SignatureLook['box'] | null
    if (!box) {
      why.push(`field ${ref.toString()}: appearance has no BBox`)
      continue
    }

    let mark: SignatureLook['mark'] | null = null
    let label: SignatureLook['label'] | null = null
    const lines: SignatureLook['lines'] = []
    let known = true
    for (const leaf of leaves) {
      const tokens = tokenize(leaf.content)
      if (tokens.length === 0) continue // A blank layer (`% DSBlank`).
      if (/%\s*DS(Unknown|Valid|Invalid)/.test(leaf.content)) {
        const [x0, y0, x1, y1] = leaf.bbox
        const corners = [
          [x0, y0],
          [x1, y0],
          [x0, y1],
          [x1, y1]
        ].map(([x, y]) => [x * leaf.matrix[0] + y * leaf.matrix[2] + leaf.matrix[4], x * leaf.matrix[1] + y * leaf.matrix[3] + leaf.matrix[5]])
        const xs = corners.map((corner) => corner[0])
        const ys = corners.map((corner) => corner[1])
        mark = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
        continue
      }
      const runs = textRuns(leaf.content, leaf.matrix)
      if (!runs || runs.length === 0) {
        why.push(`field ${ref.toString()}: a layer draws more than text (${leaf.content.slice(0, 60).replace(/s+/g, ' ')})`)
        known = false
        break
      }
      if (/^signature/i.test(runs[0].text)) label = { x: runs[0].x, y: runs[0].y, size: runs[0].size }
      else lines.push(...runs)
    }
    if (!known || !mark || !label) {
      if (known) why.push(`field ${ref.toString()}: ${leaves.length} layers, mark ${mark ? 'found' : 'missing'}, label ${label ? 'found' : 'missing'}`)
      continue
    }
    looks.push({
      fieldObjectId: ref instanceof PDFRef ? ref.objectNumber : null,
      fieldName: textOf(object, 'T'),
      box,
      lines,
      mark,
      label
    })
  }
  return { looks, hints }
}
