import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
  PDFDocument,
  PDFNumber,
  PDFOperator,
  clip,
  concatTransformationMatrix,
  drawObject,
  endPath,
  fill,
  rectangle,
  setFillingRgbColor,
  setGraphicsState,
  PDFOperatorNames,
  StandardFonts,
  TextRenderingMode,
  beginText,
  degrees,
  rgb,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText
} from 'pdf-lib'
import { PdfError, type BackgroundOptions, type ImagePage, type ImagesToPdfOptions, type NewButton, type NewFormField, type FormFieldRef, type NewImage, type NewLink, type PageRect, type OutlineEdit, type PageText, type StampTextOptions, type TextLayerPage } from './types'

/** Page sizes in points (1/72 inch). */
const PAGE_SIZES = { letter: { width: 612, height: 792 }, a4: { width: 595.28, height: 841.89 } } as const

/** Builds a PDF with one page per JPEG image. */
export async function imagesToPdf(images: ImagePage[], options: ImagesToPdfOptions): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  for (const image of images) {
    const embedded = await doc.embedJpg(new Uint8Array(image.data))
    let width: number
    let height: number
    if (options.pageSize === 'image') {
      width = (image.width * 72) / image.dpi
      height = (image.height * 72) / image.dpi
    } else {
      const base = PAGE_SIZES[options.pageSize]
      // Turn the page to match the picture, so a wide photo is not shrunk onto a tall page.
      const landscape = image.width > image.height
      width = landscape ? base.height : base.width
      height = landscape ? base.width : base.height
    }
    const page = doc.addPage([width, height])
    const scale = Math.min(width / image.width, height / image.height)
    const drawWidth = image.width * scale
    const drawHeight = image.height * scale
    page.drawImage(embedded, { x: (width - drawWidth) / 2, y: (height - drawHeight) / 2, width: drawWidth, height: drawHeight })
  }
  doc.setProducer('Folio')
  doc.setCreator('Folio')
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

/**
 * A one-page PDF holding a picture, to use as the appearance of a stamp on a page that is displayed turned.
 * The stamp is `width` x `height` points as displayed; its page-space box is the other way round for a
 * quarter turn, and the picture is turned back by the page's turns so it reads upright on screen.
 */
export async function stampAppearancePdf(image: ArrayBuffer, turns: number, width: number, height: number): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(image)
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50
  const doc = await PDFDocument.create()
  const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
  const odd = turns % 2 === 1
  const page = doc.addPage(odd ? [height, width] : [width, height])
  // pdf-lib turns a picture counter-clockwise about its bottom-left corner; the offsets put it back inside the page.
  const placement = [
    { x: 0, y: 0, angle: 0 },
    { x: height, y: 0, angle: 90 },
    { x: width, y: height, angle: 180 },
    { x: 0, y: width, angle: 270 }
  ][turns % 4]
  page.drawImage(embedded, { x: placement.x, y: placement.y, width, height, rotate: degrees(placement.angle) })
  const saved = await doc.save()
  return saved.buffer.slice(saved.byteOffset, saved.byteOffset + saved.byteLength) as ArrayBuffer
}

/** Safety cap on walking a damaged outline, whose links may loop. */
const MAX_OUTLINE_ENTRIES = 100000

function outlineKids(doc: PDFDocument, parent: PDFDict): PDFRef[] {
  const kids: PDFRef[] = []
  let next = parent.get(PDFName.of('First'))
  while (next instanceof PDFRef && kids.length < MAX_OUTLINE_ENTRIES) {
    kids.push(next)
    next = doc.context.lookup(next, PDFDict).get(PDFName.of('Next'))
  }
  return kids
}

/** Points `parent` at `kids` in order, and each kid back at its parent and neighbours. */
function linkOutline(doc: PDFDocument, parentRef: PDFRef, parent: PDFDict, kids: PDFRef[]): void {
  const dictOf = (ref: PDFRef): PDFDict => doc.context.lookup(ref, PDFDict)
  if (kids.length === 0) {
    for (const key of ['First', 'Last', 'Count']) parent.delete(PDFName.of(key))
    return
  }
  parent.set(PDFName.of('First'), kids[0])
  parent.set(PDFName.of('Last'), kids[kids.length - 1])
  kids.forEach((ref, index) => {
    const dict = dictOf(ref)
    dict.set(PDFName.of('Parent'), parentRef)
    if (index > 0) dict.set(PDFName.of('Prev'), kids[index - 1])
    else dict.delete(PDFName.of('Prev'))
    if (index < kids.length - 1) dict.set(PDFName.of('Next'), kids[index + 1])
    else dict.delete(PDFName.of('Next'))
  })
}

/** Rewrites every /Count of an outline: how many entries show below it, negative for an entry left closed. */
function recountOutline(doc: PDFDocument, dict: PDFDict, isRoot: boolean): number {
  let shown = 0
  for (const ref of outlineKids(doc, dict)) {
    const kid = doc.context.lookup(ref, PDFDict)
    const wasClosed = (kid.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber() ?? 0) < 0
    const below = recountOutline(doc, kid, false)
    if (below > 0) kid.set(PDFName.of('Count'), PDFNumber.of(wasClosed ? -below : below))
    else kid.delete(PDFName.of('Count'))
    shown += 1 + (wasClosed ? 0 : below)
  }
  if (isRoot) dict.set(PDFName.of('Count'), PDFNumber.of(shown))
  return shown
}

/** Adds, renames, deletes or rearranges a bookmark, keeping every other entry exactly as it was. */
export function editOutline(doc: PDFDocument, edit: OutlineEdit): void {
  const { context } = doc
  let rootRef = doc.catalog.get(PDFName.of('Outlines'))
  if (!(rootRef instanceof PDFRef)) {
    if (edit.kind !== 'add') throw new Error('This document has no bookmarks.')
    rootRef = context.register(context.obj({ Type: 'Outlines' }))
    doc.catalog.set(PDFName.of('Outlines'), rootRef)
  }
  const root = context.lookup(rootRef, PDFDict)

  /** The entry a path leads to: where it lives, and its place among its siblings. */
  const locate = (path: number[]): { parentRef: PDFRef; parent: PDFDict; siblings: PDFRef[]; index: number } => {
    let parentRef = rootRef as PDFRef
    let parent = root
    let siblings = outlineKids(doc, parent)
    for (let depth = 0; depth < path.length - 1; depth += 1) {
      parentRef = siblings[path[depth]]
      if (!parentRef) throw new Error('That bookmark is no longer in the document. Check the bookmark list and try again.')
      parent = context.lookup(parentRef, PDFDict)
      siblings = outlineKids(doc, parent)
    }
    const index = path[path.length - 1]
    if (!siblings[index]) throw new Error('That bookmark is no longer in the document. Check the bookmark list and try again.')
    return { parentRef, parent, siblings, index }
  }
  const relink = (parentRef: PDFRef, parent: PDFDict, siblings: PDFRef[]): void => linkOutline(doc, parentRef, parent, siblings)

  switch (edit.kind) {
    case 'add': {
      let parentRef = rootRef as PDFRef
      let parent = root
      for (const step of edit.parent) {
        const kids = outlineKids(doc, parent)
        if (!kids[step]) throw new Error('That bookmark is no longer in the document. Check the bookmark list and try again.')
        parentRef = kids[step]
        parent = context.lookup(parentRef, PDFDict)
      }
      const entry = context.register(
        context.obj({
          Title: PDFHexString.fromText(edit.title),
          Parent: parentRef,
          Dest: [doc.getPage(edit.page).ref, PDFName.of('Fit')]
        })
      )
      relink(parentRef, parent, [...outlineKids(doc, parent), entry])
      break
    }
    case 'rename': {
      const { siblings, index } = locate(edit.path)
      context.lookup(siblings[index], PDFDict).set(PDFName.of('Title'), PDFHexString.fromText(edit.title))
      break
    }
    case 'delete': {
      const { parentRef, parent, siblings, index } = locate(edit.path)
      relink(parentRef, parent, siblings.filter((_ref, i) => i !== index))
      break
    }
    case 'move': {
      const { parentRef, parent, siblings, index } = locate(edit.path)
      const target = index + edit.by
      if (target < 0 || target >= siblings.length) return
      const next = [...siblings]
      ;[next[index], next[target]] = [next[target], next[index]]
      relink(parentRef, parent, next)
      break
    }
    case 'indent': {
      const { parentRef, parent, siblings, index } = locate(edit.path)
      if (index === 0) return
      const newParentRef = siblings[index - 1]
      const newParent = context.lookup(newParentRef, PDFDict)
      const moving = siblings[index]
      relink(parentRef, parent, siblings.filter((_ref, i) => i !== index))
      relink(newParentRef, newParent, [...outlineKids(doc, newParent), moving])
      break
    }
    case 'outdent': {
      if (edit.path.length < 2) return
      const { parentRef, parent, siblings, index } = locate(edit.path)
      const grand = locate(edit.path.slice(0, -1))
      const moving = siblings[index]
      relink(parentRef, parent, siblings.filter((_ref, i) => i !== index))
      const after = [...grand.siblings]
      after.splice(grand.index + 1, 0, moving)
      relink(grand.parentRef, grand.parent, after)
      break
    }
  }
  recountOutline(doc, root, true)
}

/** The /T name of a field dictionary, which may be stored as a plain or a hex string. */
function titleOf(dict: PDFDict | undefined): string | undefined {
  const value = dict?.lookup(PDFName.of('T'))
  return value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : undefined
}

/**
 * Makes the fields called `fieldName` on a page turn their text with the page (the widget's /MK /R entry), so
 * what is typed into a field added to a page with a /Rotate entry reads upright. Returns how many were set.
 */
export function turnFieldText(doc: PDFDocument, pageIndex: number, fieldName: string): number {
  const page = doc.getPage(pageIndex)
  const angle = ((page.getRotation().angle % 360) + 360) % 360
  if (angle === 0) return 0
  const { context } = doc
  let turned = 0
  for (const entry of page.node.Annots()?.asArray() ?? []) {
    const widget = context.lookupMaybe(entry, PDFDict)
    if (!widget || widget.get(PDFName.of('Subtype')) !== PDFName.of('Widget')) continue
    // A field's name sits on the widget itself, or on its parent when several widgets share a field.
    const own = titleOf(widget)
    const parent = titleOf(widget.lookupMaybe(PDFName.of('Parent'), PDFDict))
    if ((own ?? parent) !== fieldName) continue
    const characteristics = widget.lookupMaybe(PDFName.of('MK'), PDFDict) ?? context.obj({})
    characteristics.set(PDFName.of('R'), PDFNumber.of(angle))
    widget.set(PDFName.of('MK'), characteristics)
    turned += 1
  }
  return turned
}

/** Adds an empty signature field to a page; `area` is in points from the top-left. */
export function addSignatureFieldTo(doc: PDFDocument, pageIndex: number, area: { x: number; y: number; width: number; height: number }, name: string): void {
  const { context } = doc
  const page = doc.getPage(pageIndex)
  const { width: userWidth, height: userHeight } = page.getSize()
  const turns = (((page.getRotation().angle / 90) % 4) + 4) % 4
  // Displayed point (from the top-left, page turns applied) to page space (from the bottom-left).
  const toPage = (x: number, y: number): [number, number] =>
    turns === 0 ? [x, userHeight - y] : turns === 1 ? [y, x] : turns === 2 ? [userWidth - x, y] : [userWidth - y, userHeight - x]
  const [x1, y1] = toPage(area.x, area.y)
  const [x2, y2] = toPage(area.x + area.width, area.y + area.height)
  const widget = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      T: PDFString.of(name),
      F: 4,
      Rect: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)],
      P: page.ref
    })
  )
  const annotations = page.node.Annots() ?? context.obj([])
  annotations.push(widget)
  page.node.set(PDFName.of('Annots'), annotations)
  let form = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict)
  if (!form) {
    form = context.obj({ Fields: [] })
    doc.catalog.set(PDFName.of('AcroForm'), context.register(form))
  }
  form.lookup(PDFName.of('Fields'), PDFArray).push(widget)
}

/**
 * Adds invisible text over the pages of a document, so scanned pages can be searched and copied.
 * Each recognised word is placed at its box with the page's own rotation taken into account, in
 * Helvetica stretched to the width of the box. Returns how many words were placed.
 */
export async function addTextLayer(doc: PDFDocument, pages: TextLayerPage[]): Promise<number> {
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const canEncode = (code: number): boolean => font.getCharacterSet().includes(code)
  let placed = 0

  for (const { page: index, words } of pages) {
    const page = doc.getPage(index)
    const rotation = ((page.getRotation().angle % 360) + 360) % 360
    const { width: userWidth, height: userHeight } = page.getSize()
    const fontKey = page.node.newFontDictionary(font.name, font.ref)
    const operators = [pushGraphicsState()]

    for (const word of words) {
      // Helvetica here covers Western European text; other characters become question marks.
      const text = Array.from(word.text.normalize('NFC'))
        .map((character) => (canEncode(character.codePointAt(0)!) ? character : '?'))
        .join('')
      if (text.replace(/\?/g, '').length === 0 || word.width <= 0 || word.height <= 0) continue
      const size = Math.max(1, word.height * 0.85)
      const natural = font.widthOfTextAtSize(text, size)
      if (natural <= 0) continue
      const scale = (word.width / natural) * 100

      // Where the baseline starts, in displayed points from the top-left, then in page space.
      const dx = word.x
      const dy = word.y + word.height * 0.8
      let matrix: [number, number, number, number, number, number]
      switch (rotation) {
        case 90:
          matrix = [0, 1, -1, 0, dy, dx]
          break
        case 180:
          matrix = [-1, 0, 0, -1, userWidth - dx, dy]
          break
        case 270:
          matrix = [0, -1, 1, 0, userWidth - dy, userHeight - dx]
          break
        default:
          matrix = [1, 0, 0, 1, dx, userHeight - dy]
      }
      operators.push(
        beginText(),
        setTextRenderingMode(TextRenderingMode.Invisible),
        setFontAndSize(fontKey, size),
        PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(scale)]),
        setTextMatrix(...matrix),
        showText(font.encodeText(text)),
        endText()
      )
      placed++
    }
    operators.push(popGraphicsState())
    page.pushOperators(...operators)
  }
  return placed
}

/** The standard font an item asks for: its family, in the weight and slant it wants. */
function standardFontOf(item: PageText): keyof typeof StandardFonts {
  const family = item.font ?? 'Helvetica'
  const bold = !!item.bold
  const italic = !!item.italic
  if (family === 'Times') return bold ? (italic ? 'TimesRomanBoldItalic' : 'TimesRomanBold') : italic ? 'TimesRomanItalic' : 'TimesRoman'
  if (family === 'Courier') return bold ? (italic ? 'CourierBoldOblique' : 'CourierBold') : italic ? 'CourierOblique' : 'Courier'
  return bold ? (italic ? 'HelveticaBoldOblique' : 'HelveticaBold') : italic ? 'HelveticaOblique' : 'Helvetica'
}

/** Standard fonts only draw Latin-1, so anything else becomes a question mark. */
const latin = (text: string): string => text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')

/**
 * Adds text to pages, placed in the page as it is displayed (a turned page gets turned text). Used for headers,
 * footers, watermarks and Bates numbers.
 */
export async function stampText(doc: PDFDocument, options: StampTextOptions): Promise<void> {
  // Every item has its own face (family, bold, italic); the same ones are embedded once.
  const embedded = new Map<string, Awaited<ReturnType<PDFDocument['embedFont']>>>()
  const itemFonts = await Promise.all(
    options.items.map(async (item) => {
      const name = standardFontOf(item)
      let face = embedded.get(name)
      if (!face) {
        face = await doc.embedFont(StandardFonts[name])
        embedded.set(name, face)
      }
      return face
    })
  )
  const pages = doc.getPages()
  const targets = options.pages ?? pages.map((_page, index) => index)
  const date = new Date().toLocaleDateString()
  // Each item gets an id, so the editor can find it again on every page that carries it.
  const batch = Math.random().toString(36).slice(2, 8)
  targets.forEach((index, order) => {
    const page = pages[index]
    if (!page) return
    const { width: w, height: h } = page.getSize()
    const turn = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270
    const dw = turn === 90 || turn === 270 ? h : w
    const dh = turn === 90 || turn === 270 ? w : h
    options.items.forEach((item, itemIndex) => {
      const bates = options.bates ? String(options.bates.start + order).padStart(options.bates.digits, '0') : ''
      const text = latin(item.text.replace(/\{pages\}/g, String(pages.length)).replace(/\{page\}/g, String(index + 1)).replace(/\{date\}/g, date).replace(/\{bates\}/g, bates))
      if (text.trim() === '') return
      // Marked as an artifact (page furniture, not content), carrying what the editor needs to treat it as one text box across pages.
      const kind = item.position === 'center' ? 'watermark' : item.text.includes('{bates}') ? 'bates' : item.position.startsWith('top') ? 'header' : 'footer'
      const subtype = kind === 'watermark' ? 'Watermark' : kind === 'header' ? 'Header' : kind === 'footer' ? 'Footer' : null
      const properties = doc.context.obj({
        Type: 'Pagination',
        ...(subtype ? { Subtype: subtype } : {}),
        PsBox: PDFString.of(`${batch}${itemIndex}`),
        PsKind: PDFString.of(kind),
        PsTemplate: PDFString.of(latin(item.text)),
        PsPos: PDFString.of(item.position)
      })
      page.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('Artifact'), properties as unknown as PDFName]))
      drawDisplayedText(page, itemFonts[itemIndex], text, item, dw, dh, turn, w, h)
      page.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent))
    })
  })
}

function drawDisplayedText(
  page: ReturnType<PDFDocument['getPages']>[number],
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
  text: string,
  item: PageText,
  dw: number,
  dh: number,
  turn: 0 | 90 | 180 | 270,
  w: number,
  h: number
): void {
  const width = font.widthOfTextAtSize(text, item.size)
  const [vertical, horizontal] = item.position === 'center' ? ['center', 'center'] : (item.position.split('-') as [string, string])
  const x = horizontal === 'left' ? item.margin : horizontal === 'right' ? dw - item.margin - width : (dw - width) / 2
  const y = vertical === 'top' ? dh - item.margin - item.size : vertical === 'bottom' ? item.margin : (dh - item.size) / 2
  // Turn the text about its middle by item.angle in the displayed page, then convert to the page's own space.
  const centreX = x + width / 2
  const centreY = y + item.size / 3
  const rad = (item.angle * Math.PI) / 180
  const originX = centreX - (Math.cos(rad) * (width / 2) - Math.sin(rad) * (item.size / 3))
  const originY = centreY - (Math.sin(rad) * (width / 2) + Math.cos(rad) * (item.size / 3))
  const [userX, userY] = turn === 0 ? [originX, originY] : turn === 90 ? [w - originY, originX] : turn === 180 ? [w - originX, h - originY] : [originY, h - originX]
  page.drawText(text, {
    x: userX,
    y: userY,
    size: item.size,
    font,
    color: rgb(item.color[0], item.color[1], item.color[2]),
    opacity: item.opacity,
    rotate: degrees(item.angle + turn)
  })
  if (item.underline) {
    // A line a little below the baseline, turned with the text: along the text by its width, down by about an eighth of the size.
    const turned = ((item.angle + turn) * Math.PI) / 180
    const down = item.size * 0.14
    const startX = userX + down * Math.sin(turned)
    const startY = userY - down * Math.cos(turned)
    page.drawLine({
      start: { x: startX, y: startY },
      end: { x: startX + width * Math.cos(turned), y: startY + width * Math.sin(turned) },
      thickness: Math.max(0.5, item.size / 18),
      color: rgb(item.color[0], item.color[1], item.color[2]),
      opacity: item.opacity
    })
  }
}

/** Draws a picture on an unrotated page, filling the given box (displayed points from the top-left). */
export async function addPicture(doc: PDFDocument, image: NewImage): Promise<void> {
  const page = doc.getPages()[image.page]
  if (!page) throw new PdfError('invalid', 'That page isn’t in the document. Go back and try again.')
  if (page.getRotation().angle % 360 !== 0) throw new PdfError('invalid', 'Images can’t be added to rotated pages yet. Set the page’s rotation to 0° and try again.')
  const picture = image.format === 'jpg' ? await doc.embedJpg(image.data) : await doc.embedPng(image.data)
  const { height } = page.getSize()
  // A picture Fill & Sign puts down carries a mark, which is how it is told from the page's own pictures later.
  if (image.tagged) page.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContent, [PDFName.of('PsFill')]))
  page.drawImage(picture, { x: image.rect.x, y: height - image.rect.y - image.rect.height, width: image.rect.width, height: image.rect.height })
  if (image.tagged) page.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent))
}

// --- Links, buttons and backgrounds ---------------------------------------------------

type Page = ReturnType<PDFDocument['getPages']>[number]

function unrotatedPage(doc: PDFDocument, index: number, what: string): Page {
  const page = doc.getPages()[index]
  if (!page) throw new PdfError('invalid', 'That page isn’t in the document. Go back and try again.')
  if (page.getRotation().angle % 360 !== 0) throw new PdfError('invalid', `${what} can’t be added to a rotated page yet. Set the page’s rotation to 0° and try again.`)
  return page
}

/** A displayed box (points from the top-left) as the page's own edges: [left, bottom, right, top]. */
function userBox(page: Page, rect: PageRect): [number, number, number, number] {
  const media = page.getMediaBox()
  const left = media.x + rect.x
  const top = media.y + media.height - rect.y
  return [left, top - rect.height, left + rect.width, top]
}

function actionFor(doc: PDFDocument, link: NewLink): PDFDict {
  if (link.url !== undefined) return doc.context.obj({ S: 'URI', URI: PDFString.of(link.url) }) as PDFDict
  const target = doc.getPages()[link.targetPage ?? 0]
  if (!target) throw new PdfError('invalid', 'The page this link points to isn’t in the document. Choose a different page.')
  return doc.context.obj({ S: 'GoTo', D: [target.ref, 'Fit'] }) as PDFDict
}

/** Adds an invisible link over a box. */
export function addLink(doc: PDFDocument, link: NewLink): void {
  const page = unrotatedPage(doc, link.page, 'A link')
  const box = userBox(page, link.rect)
  const entries: Record<string, unknown> = { Type: 'Annot', Subtype: 'Link', Rect: box, F: 4, A: actionFor(doc, link) }
  if (link.style) {
    // Drawn two ways: a border (for viewers that draw links themselves) and an appearance (for those that draw only appearances, like PDFium).
    const [red, green, blue] = [16, 8, 0].map((shift) => ((link.style!.color >> shift) & 255) / 255)
    const weight = 1
    const width = box[2] - box[0]
    const height = box[3] - box[1]
    const colour = `${red.toFixed(3)} ${green.toFixed(3)} ${blue.toFixed(3)}`
    const drawing =
      link.style.kind === 'underline'
        ? `${colour} RG ${weight} w 0 ${weight / 2} m ${width.toFixed(2)} ${weight / 2} l S`
        : `${colour} RG ${weight} w ${weight / 2} ${weight / 2} ${(width - weight).toFixed(2)} ${(height - weight).toFixed(2)} re S`
    const appearance = doc.context.register(doc.context.stream(drawing, { Type: 'XObject', Subtype: 'Form', FormType: 1, BBox: [0, 0, width, height], Resources: {} }))
    Object.assign(entries, { C: [red, green, blue], BS: { W: weight, S: link.style.kind === 'underline' ? 'U' : 'S' }, AP: { N: appearance }, PsLinkStyle: PDFString.of(`${link.style.kind}:${link.style.color.toString(16).padStart(6, '0')}`) })
  } else {
    entries.Border = [0, 0, 0]
  }
  page.node.addAnnot(doc.context.register(doc.context.obj(entries as Parameters<typeof doc.context.obj>[0])))
}

/** Takes away the link whose box is `rect` (the first that matches). */
export function removeLink(doc: PDFDocument, pageIndex: number, rect: PageRect): void {
  const page = doc.getPages()[pageIndex]
  const annots = page?.node.Annots()
  if (!page || !annots) throw new PdfError('nothing-to-do', 'Couldn’t find that link. It may have been removed already.')
  const [left, bottom, right, top] = userBox(page, rect)
  for (let index = 0; index < annots.size(); index++) {
    const annotation = annots.lookupMaybe(index, PDFDict)
    if (annotation?.get(PDFName.of('Subtype')) !== PDFName.of('Link')) continue
    const box = annotation.lookupMaybe(PDFName.of('Rect'), PDFArray)
    if (!box || box.size() < 4) continue
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => (box.lookup(i, PDFNumber) as PDFNumber).asNumber())
    if (Math.abs(Math.min(a, c) - left) < 2 && Math.abs(Math.min(b, d) - bottom) < 2 && Math.abs(Math.max(a, c) - right) < 2 && Math.abs(Math.max(b, d) - top) < 2) {
      annots.remove(index)
      return
    }
  }
  throw new PdfError('nothing-to-do', 'Couldn’t find that link. It may have been removed already.')
}

/**
 * Adds a push button: a form field with a caption and an action. A link is laid over it too, so the button also works in
 * viewers that follow links but do not run form actions (this one).
 */
export async function addButton(doc: PDFDocument, button: NewButton): Promise<void> {
  const page = unrotatedPage(doc, button.page, 'A button')
  const form = doc.getForm()
  const taken = new Set(form.getFields().map((field) => field.getName()))
  let number = 1
  while (taken.has(`Button${number}`)) number++
  const field = form.createButton(`Button${number}`)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const [left, bottom, right, top] = userBox(page, button.rect)
  field.addToPage(button.caption, page, {
    x: left,
    y: bottom,
    width: right - left,
    height: top - bottom,
    font,
    textColor: rgb(0, 0, 0),
    backgroundColor: rgb(0.9, 0.9, 0.9),
    borderColor: rgb(0.35, 0.35, 0.35),
    borderWidth: 1
  })
  field.setFontSize(Math.max(6, Math.min(16, (top - bottom) * 0.5)))
  field.defaultUpdateAppearances(font)
  field.acroField.getWidgets()[0].dict.set(PDFName.of('A'), actionFor(doc, button))
  addLink(doc, button)
}

/** A field's full name: its own name after those of the fields it sits under, joined by dots. */
function fullFieldName(dict: PDFDict): string {
  const parts: string[] = []
  for (let current: PDFDict | undefined = dict; current; current = current.lookupMaybe(PDFName.of('Parent'), PDFDict)) {
    const name = current.lookupMaybe(PDFName.of('T'), PDFString, PDFHexString)
    if (name) parts.unshift(name.decodeText())
  }
  return parts.join('.')
}

/**
 * Takes fields out of the document, widgets and all (PDFium's own removal leaves the field in the form, so a field of the
 * same name cannot be put back). Each entry is one field, or one button of a radio group, found by its name and its place
 * on the page. It works on the raw objects, so a form that PDFium left with a dangling entry (a removed button still listed
 * under its group) can still be cleaned up; such entries are dropped on the way.
 */
export function removeFormFields(doc: PDFDocument, fields: FormFieldRef[]): void {
  const pages = doc.getPages()
  const acroForm = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict)
  const sameRef = (a: unknown, b: unknown): boolean => a === b || (a instanceof PDFRef && b instanceof PDFRef && a.toString() === b.toString())
  const dropFrom = (array: PDFArray, ref: unknown): void => {
    for (let i = array.size() - 1; i >= 0; i--) {
      const entry = array.get(i)
      // The removed one, and any entry that no longer leads to an object.
      if (sameRef(entry, ref) || !array.lookupMaybe(i, PDFDict)) array.remove(i)
    }
  }
  for (const item of fields) {
    const page = pages[item.page]
    if (!page) continue
    const turns = (((page.getRotation().angle / 90) % 4) + 4) % 4
    const { width, height } = page.getSize()
    const toPage = (x: number, y: number): [number, number] => (turns === 0 ? [x, height - y] : turns === 1 ? [y, x] : turns === 2 ? [width - x, y] : [width - y, height - x])
    const [x1, y1] = toPage(item.rect.x, item.rect.y)
    const [x2, y2] = toPage(item.rect.x + item.rect.width, item.rect.y + item.rect.height)
    const want = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]
    let bestRef: PDFRef | undefined
    let best: PDFDict | undefined
    let bestError = Infinity
    for (const entry of page.node.Annots()?.asArray() ?? []) {
      if (!(entry instanceof PDFRef)) continue
      const dict = doc.context.lookupMaybe(entry, PDFDict)
      if (!dict || dict.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText() !== 'Widget' || fullFieldName(dict) !== item.name) continue
      const rect = dict.lookupMaybe(PDFName.of('Rect'), PDFArray)?.asRectangle()
      if (!rect) continue
      const error = Math.abs(rect.x - want[0]) + Math.abs(rect.y - want[1]) + Math.abs(rect.x + rect.width - want[2]) + Math.abs(rect.y + rect.height - want[3])
      if (error < bestError) {
        bestError = error
        bestRef = entry
        best = dict
      }
    }
    if (!bestRef || !best) continue
    page.node.removeAnnot(bestRef)
    // Up from the widget: leave each field that has nothing left in it, until one that still has other buttons (or the form itself).
    let childRef: PDFRef = bestRef
    let child: PDFDict = best
    for (;;) {
      const parentRef = child.get(PDFName.of('Parent'))
      const parent = parentRef instanceof PDFRef ? doc.context.lookupMaybe(parentRef, PDFDict) : undefined
      if (parentRef instanceof PDFRef && parent) {
        const kids = parent.lookupMaybe(PDFName.of('Kids'), PDFArray)
        if (kids) dropFrom(kids, childRef)
        if (kids && kids.size() > 0) break
        childRef = parentRef
        child = parent
        continue
      }
      const top = acroForm?.lookupMaybe(PDFName.of('Fields'), PDFArray)
      if (top) dropFrom(top, childRef)
      break
    }
  }
}

const script = (doc: PDFDocument, code: string): PDFDict => doc.context.obj({ S: 'JavaScript', JS: PDFString.of(code) }) as PDFDict

/**
 * Adds a push button, a date field or an image field. A date field is a text field that formats what is typed as a date and
 * refuses other text (through the script entries Acrobat and most viewers run); an image field is a button without a
 * caption whose script asks for a picture to put in it.
 */
export async function addFormField(doc: PDFDocument, field: NewFormField): Promise<void> {
  const page = unrotatedPage(doc, field.page, 'A field')
  const form = doc.getForm()
  let taken = false
  try {
    taken = form.getFields().some((existing) => existing.getName() === field.name)
  } catch {
    // A form with a dangling entry cannot be listed; the name was made unique by the caller anyway.
  }
  if (taken) throw new PdfError('invalid', `A field named “${field.name}” already exists. Choose a different name.`)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const [left, bottom, right, top] = userBox(page, field.rect)
  const box = { x: left, y: bottom, width: right - left, height: top - bottom, font, borderWidth: 1, borderColor: rgb(0.31, 0.31, 0.31) }
  if (field.kind === 'date') {
    const text = form.createTextField(field.name)
    text.addToPage(page, { ...box, backgroundColor: rgb(1, 1, 0.88), textColor: rgb(0, 0, 0) })
    text.setFontSize(11)
    text.updateAppearances(font)
    const format = 'mm/dd/yyyy'
    text.acroField.dict.set(PDFName.of('TU'), PDFString.of(`Date (${format})`))
    text.acroField.dict.set(PDFName.of('AA'), doc.context.obj({ F: script(doc, `AFDate_FormatEx("${format}");`), K: script(doc, `AFDate_KeystrokeEx("${format}");`) }))
    return
  }
  const button = form.createButton(field.name)
  if (field.kind === 'button') {
    button.addToPage('Button', page, { ...box, textColor: rgb(0, 0, 0), backgroundColor: rgb(0.9, 0.9, 0.9) })
    button.setFontSize(Math.max(6, Math.min(16, (top - bottom) * 0.5)))
    button.defaultUpdateAppearances(font)
    return
  }
  button.addToPage('', page, { ...box, backgroundColor: rgb(0.9, 0.95, 1) })
  const widget = button.acroField.getWidgets()[0]
  // Icon only (no caption), and a click asks for the picture.
  widget.dict.lookup(PDFName.of('MK'), PDFDict).set(PDFName.of('TP'), PDFNumber.of(1))
  widget.dict.set(PDFName.of('A'), script(doc, 'event.target.buttonImportIcon();'))
  button.acroField.dict.set(PDFName.of('TU'), PDFString.of('Click to choose an image'))
}

/** Draws a colour or a picture behind the content of the chosen pages. */
export async function addBackground(doc: PDFDocument, options: BackgroundOptions): Promise<void> {
  const pages = doc.getPages()
  const targets = options.pages ?? pages.map((_page, index) => index)
  const picture = options.image ? (options.image.format === 'jpg' ? await doc.embedJpg(options.image.data) : await doc.embedPng(options.image.data)) : null
  const opacity = doc.context.obj({ Type: 'ExtGState', ca: options.opacity, CA: options.opacity })
  const opacityRef = doc.context.register(opacity)
  for (const index of targets) {
    const page = pages[index]
    if (!page) continue
    const media = page.getMediaBox()
    const operators = [pushGraphicsState(), setGraphicsState(PDFName.of('PsBackgroundState'))]
    page.node.setExtGState(PDFName.of('PsBackgroundState'), opacityRef)
    if (picture) {
      // The picture covers the page, centred, with what spills over cut off.
      const scale = Math.max(media.width / picture.width, media.height / picture.height)
      const width = picture.width * scale
      const height = picture.height * scale
      page.node.setXObject(PDFName.of('PsBackgroundImage'), picture.ref)
      operators.push(
        rectangle(media.x, media.y, media.width, media.height),
        clip(),
        endPath(),
        concatTransformationMatrix(width, 0, 0, height, media.x + (media.width - width) / 2, media.y + (media.height - height) / 2),
        drawObject(PDFName.of('PsBackgroundImage'))
      )
    } else if (options.color) {
      operators.push(setFillingRgbColor(options.color[0], options.color[1], options.color[2]), rectangle(media.x, media.y, media.width, media.height), fill())
    }
    operators.push(popGraphicsState())
    const stream = doc.context.register(doc.context.contentStream(operators))
    const existing = page.node.get(PDFName.of('Contents'))
    const rest = existing instanceof PDFArray ? existing.asArray() : existing ? [existing] : []
    page.node.set(PDFName.of('Contents'), doc.context.obj([stream, ...rest]))
  }
}
