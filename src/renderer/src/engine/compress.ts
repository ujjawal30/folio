import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream, type PDFObject } from 'pdf-lib'
import { liveObjects } from './hiddenData'
import type { CompressOptions, CompressReport } from './types'

// Making a PDF smaller without PDFium: images that are larger than the preset needs are scaled
// down and re-encoded as JPEG, streams that were stored uncompressed are deflated, and objects
// nothing refers to are dropped (the caller prunes and saves). Only plain 8-bit grey and RGB
// images without masks are touched; everything else is left exactly as it was.

const name = PDFName.of
const MIN_PIXELS = 40_000
const MAX_PIXELS = 60_000_000
/** A replacement must be at least this much smaller to be worth the loss of quality. */
const MIN_GAIN = 0.92
/** Streams shorter than this do not repay the cost of a filter entry. */
const MIN_STREAM = 128

const numberOf = (value: PDFObject | undefined, fallback: number): number =>
  value instanceof PDFNumber ? value.asNumber() : fallback

const nameOf = (value: PDFObject | undefined): string | undefined =>
  value instanceof PDFName ? value.decodeText() : undefined

/** The single filter of a stream, or null when it has none, or undefined when it has several. */
function filterOf(dict: PDFDict, doc: PDFDocument): string | null | undefined {
  const filter = doc.context.lookup(dict.get(name('Filter')))
  if (filter === undefined) return null
  if (filter instanceof PDFName) return filter.decodeText()
  if ('size' in filter && typeof (filter as { size: () => number }).size === 'function') {
    const list = filter as unknown as { size(): number; get(index: number): PDFObject }
    return list.size() === 1 ? nameOf(list.get(0)) : undefined
  }
  return undefined
}

/** 3 for RGB, 1 for grey, or 0 for a colour space this code does not rewrite. */
function componentsOf(dict: PDFDict, doc: PDFDocument): number {
  const space = doc.context.lookup(dict.get(name('ColorSpace')))
  const direct = nameOf(space)
  if (direct === 'DeviceRGB') return 3
  if (direct === 'DeviceGray') return 1
  if (space && 'size' in space && typeof (space as { size: () => number }).size === 'function') {
    const list = space as unknown as { size(): number; get(index: number): PDFObject }
    if (list.size() === 2 && nameOf(list.get(0)) === 'ICCBased') {
      const profile = doc.context.lookup(list.get(1))
      const dictionary = profile instanceof PDFRawStream ? profile.dict : undefined
      const n = numberOf(dictionary?.get(name('N')), 0)
      return n === 3 || n === 1 ? n : 0
    }
  }
  return 0
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function scaledSize(width: number, height: number, maxSide: number | null): { width: number; height: number } {
  if (!maxSide || Math.max(width, height) <= maxSide) return { width, height }
  const scale = maxSide / Math.max(width, height)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

async function encodeJpeg(canvas: OffscreenCanvas, quality: number): Promise<Uint8Array> {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality })
  return new Uint8Array(await blob.arrayBuffer())
}

/** Draws a source scaled to `size` on a white canvas (JPEG has no transparency). */
function drawScaled(source: CanvasImageSource, size: { width: number; height: number }): OffscreenCanvas {
  const canvas = new OffscreenCanvas(size.width, size.height)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, size.width, size.height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, size.width, size.height)
  return canvas
}

/** Many distinct colours means a photograph, which JPEG suits; few means line art, which it would smear. */
function looksLikePhoto(pixels: Uint8Array | Uint8ClampedArray, components: number): boolean {
  const seen = new Set<number>()
  const total = Math.floor(pixels.length / components)
  const step = Math.max(1, Math.floor(total / 4096))
  for (let pixel = 0; pixel < total; pixel += step) {
    const at = pixel * components
    seen.add(components === 3 ? (pixels[at] << 16) | (pixels[at + 1] << 8) | pixels[at + 2] : pixels[at])
    if (seen.size > 400) return true
  }
  return seen.size > 200
}

interface Replacement {
  bytes: Uint8Array
  width: number
  height: number
  /** DeviceRGB for a JPEG made on a canvas; DeviceGray / DeviceRGB when raw samples were kept. */
  space: 'DeviceRGB' | 'DeviceGray'
  filter: 'DCTDecode' | 'FlateDecode'
}

async function rework(
  doc: PDFDocument,
  stream: PDFRawStream,
  options: CompressOptions
): Promise<Replacement | null> {
  const dict = stream.dict
  const width = numberOf(doc.context.lookup(dict.get(name('Width'))), 0)
  const height = numberOf(doc.context.lookup(dict.get(name('Height'))), 0)
  if (width * height < MIN_PIXELS || width * height > MAX_PIXELS) return null
  if (dict.has(name('SMask')) || dict.has(name('Mask')) || dict.has(name('Decode'))) return null
  if (doc.context.lookup(dict.get(name('ImageMask')))?.toString() === 'true') return null
  if (numberOf(doc.context.lookup(dict.get(name('BitsPerComponent'))), 8) !== 8) return null
  const components = componentsOf(dict, doc)
  if (components === 0) return null
  const filter = filterOf(dict, doc)
  const target = scaledSize(width, height, options.maxImageSide)
  const shrinks = target.width < width

  if (filter === 'DCTDecode') {
    if (!shrinks && options.jpegQuality === null) return null
    let bitmap: ImageBitmap
    try {
      bitmap = await createImageBitmap(new Blob([stream.contents as BlobPart], { type: 'image/jpeg' }))
    } catch {
      return null
    }
    try {
      const bytes = await encodeJpeg(drawScaled(bitmap, target), options.jpegQuality ?? 0.85)
      return { bytes, ...target, space: 'DeviceRGB', filter: 'DCTDecode' }
    } finally {
      bitmap.close()
    }
  }

  if (filter === null || filter === 'FlateDecode') {
    let pixels: Uint8Array
    try {
      pixels = decodePDFRawStream(stream).decode()
    } catch {
      return null
    }
    if (pixels.length < width * height * components) return null
    const rgba = new Uint8ClampedArray(width * height * 4)
    for (let i = 0, j = 0; i < width * height; i++, j += 4) {
      const at = i * components
      rgba[j] = pixels[at]
      rgba[j + 1] = components === 3 ? pixels[at + 1] : pixels[at]
      rgba[j + 2] = components === 3 ? pixels[at + 2] : pixels[at]
      rgba[j + 3] = 255
    }
    const full = new OffscreenCanvas(width, height)
    full.getContext('2d')!.putImageData(new ImageData(rgba, width, height), 0, 0)
    const photo = looksLikePhoto(pixels, components)
    if (photo && options.jpegQuality !== null) {
      const bytes = await encodeJpeg(drawScaled(full, target), options.jpegQuality)
      return { bytes, ...target, space: 'DeviceRGB', filter: 'DCTDecode' }
    }
    if (!shrinks) return null
    // Line art keeps its exactness: only scaled down, still lossless.
    const small = drawScaled(full, target).getContext('2d')!.getImageData(0, 0, target.width, target.height).data
    const samples = new Uint8Array(target.width * target.height * components)
    for (let i = 0, j = 0; i < target.width * target.height; i++, j += 4) {
      const at = i * components
      samples[at] = small[j]
      if (components === 3) {
        samples[at + 1] = small[j + 1]
        samples[at + 2] = small[j + 2]
      }
    }
    return { bytes: await deflate(samples), ...target, space: components === 3 ? 'DeviceRGB' : 'DeviceGray', filter: 'FlateDecode' }
  }
  return null
}

/** Applies the options to every live stream of an opened document and counts what changed. */
export async function compressStreams(doc: PDFDocument, options: CompressOptions, report: CompressReport): Promise<void> {
  const rewriteImages = options.maxImageSide !== null || options.jpegQuality !== null
  for (const [ref, object] of liveObjects(doc)) {
    if (!(object instanceof PDFRawStream)) continue
    const dict = object.dict
    const subtype = nameOf(dict.get(name('Subtype')))
    const type = nameOf(dict.get(name('Type')))

    if (subtype === 'Image') {
      if (!rewriteImages) continue
      report.imagesSeen++
      const replacement = await rework(doc, object, options).catch(() => null)
      if (!replacement || replacement.bytes.length >= object.contents.length * MIN_GAIN) continue
      const next = doc.context.obj({
        Type: 'XObject',
        Subtype: 'Image',
        Width: replacement.width,
        Height: replacement.height,
        ColorSpace: replacement.space,
        BitsPerComponent: 8,
        Filter: replacement.filter,
        Length: replacement.bytes.length
      })
      doc.context.assign(ref as PDFRef, PDFRawStream.of(next, replacement.bytes))
      report.imagesChanged++
      continue
    }

    // Streams stored without any filter (content streams, embedded fonts, ICC profiles) deflate well.
    if (!options.deflateStreams || dict.has(name('Filter')) || type === 'Metadata' || type === 'XRef' || type === 'ObjStm') continue
    if (object.contents.length < MIN_STREAM) continue
    const packed = await deflate(object.contents)
    if (packed.length >= object.contents.length * MIN_GAIN) continue
    dict.set(name('Filter'), name('FlateDecode'))
    dict.set(name('Length'), PDFNumber.of(packed.length))
    doc.context.assign(ref as PDFRef, PDFRawStream.of(dict, packed))
    report.streamsCompressed++
  }
}
