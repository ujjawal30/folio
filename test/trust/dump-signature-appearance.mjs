// Prints how the appearance of each signature field in a PDF is built (its forms, layers and the drawing
// instructions), and nothing else from the file: no page content, no text outside the signature box.
//   node test/trust/dump-signature-appearance.mjs <file.pdf>
import { readFileSync } from 'node:fs'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream } from 'pdf-lib'

const path = process.argv[2]
if (!path) {
  console.error('Usage: node test/trust/dump-signature-appearance.mjs <file.pdf>')
  process.exit(2)
}
let bytes = readFileSync(path)
let doc
try {
  doc = await PDFDocument.load(bytes, { updateMetadata: false })
} catch (error) {
  if (!/encrypt/i.test(String(error))) throw error
  // Protected (UIDAI letters are): let PDFium open it with an empty password, drop the protection from a copy in memory, and read that.
  const { init } = await import('@embedpdf/pdfium')
  const { PdfiumNative } = await import('@embedpdf/engines/pdfium')
  const wasmBinary = readFileSync(new URL('../../node_modules/@embedpdf/pdfium/dist/pdfium.wasm', import.meta.url))
  const pdfium = await init({ wasmBinary })
  const native = new PdfiumNative(pdfium, { fontFallback: null })
  const opened = await native
    .openDocumentBuffer({ id: 'dump', content: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }, { password: process.env.PDF_PASSWORD ?? '' })
    .toPromise()
    .catch((failure) => {
      if (failure?.reason?.code === 4) {
        console.error('This file needs a password. Set it for this run only, for example in PowerShell:\n  $env:PDF_PASSWORD = "<password>"; node test/trust/dump-signature-appearance.mjs "<file.pdf>"')
        process.exit(3)
      }
      throw failure
    })
  await native.removeEncryption(opened).toPromise()
  bytes = Buffer.from(await native.saveAsCopy(opened).toPromise())
  doc = await PDFDocument.load(bytes, { updateMetadata: false })
}
const { context } = doc

const show = (value, depth = 0) => {
  if (value === undefined) return '-'
  const resolved = value instanceof PDFRef ? context.lookup(value) : value
  if (resolved instanceof PDFArray) return `[${resolved.asArray().map((item) => show(item, depth + 1)).join(' ')}]`
  if (resolved instanceof PDFNumber) return String(resolved.asNumber())
  return resolved?.toString?.() ?? String(resolved)
}

const content = (stream) => {
  try {
    const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents()
    return Buffer.from(bytes).toString('latin1').replace(/[^\x20-\x7e\n]/g, '.').replace(/\n{2,}/g, '\n')
  } catch (error) {
    return `(could not decode: ${error.message})`
  }
}

const seen = new Set()
function form(label, ref, depth) {
  const pad = '  '.repeat(depth)
  const object = ref instanceof PDFRef ? context.lookup(ref) : ref
  const id = ref instanceof PDFRef ? `${ref.objectNumber} ${ref.generationNumber} R` : 'inline'
  if (!(object instanceof PDFStream)) {
    console.log(`${pad}${label}: ${id} is not a stream (${object?.constructor?.name})`)
    return
  }
  const dict = object.dict
  console.log(`${pad}${label}: ${id}  BBox ${show(dict.get(PDFName.of('BBox')))}  Matrix ${show(dict.get(PDFName.of('Matrix')))}  Subtype ${show(dict.get(PDFName.of('Subtype')))}  OC ${show(dict.get(PDFName.of('OC')))}`)
  const text = content(object).trim()
  console.log(`${pad}  content (${text.length} chars):`)
  for (const line of text.slice(0, 700).split('\n')) console.log(`${pad}    ${line}`)
  if (text.length > 700) console.log(`${pad}    ...`)
  const resources = dict.lookupMaybe(PDFName.of('Resources'), PDFDict)
  if (!resources) return
  const fonts = resources.lookupMaybe(PDFName.of('Font'), PDFDict)
  if (fonts) console.log(`${pad}  fonts: ${fonts.keys().map((key) => key.toString()).join(' ')}`)
  const xobjects = resources.lookupMaybe(PDFName.of('XObject'), PDFDict)
  if (!xobjects) return
  for (const key of xobjects.keys()) {
    const child = xobjects.get(key)
    const mark = child instanceof PDFRef ? child.objectNumber : null
    if (mark !== null && seen.has(mark)) {
      console.log(`${pad}  ${key.toString()}: ${mark} 0 R (already shown)`)
      continue
    }
    if (mark !== null) seen.add(mark)
    if (depth < 4) form(key.toString(), child, depth + 1)
  }
}

let found = 0
for (const [ref, object] of context.enumerateIndirectObjects()) {
  if (!(object instanceof PDFDict)) continue
  const type = object.lookup(PDFName.of('FT'))
  const value = object.lookup(PDFName.of('V'))
  if (type?.toString() !== '/Sig' || !(value instanceof PDFDict)) continue
  found++
  console.log(`\nSignature field ${ref.objectNumber} 0 R  T=${show(object.get(PDFName.of('T')))}  Rect ${show(object.get(PDFName.of('Rect')))}  F ${show(object.get(PDFName.of('F')))}  MK ${object.has(PDFName.of('MK')) ? 'yes' : 'no'}`)
  const ap = object.lookupMaybe(PDFName.of('AP'), PDFDict)
  const normal = ap?.get(PDFName.of('N'))
  if (!normal) console.log('  no /AP /N')
  else form('AP/N', normal, 1)
}
if (found === 0) console.log('No signed signature field found.')
