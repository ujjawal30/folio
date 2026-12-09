import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, type PDFObject } from 'pdf-lib'
import { liveObjects, removeHiddenData } from './hiddenData'
import type { PdfAIssue, PdfAReport } from './types'

// A check against the most common reasons a file is not PDF/A, and a conversion that fixes the
// ones that can be fixed without redrawing the pages (metadata, colour profile, scripts,
// attachments, annotation flags). It is NOT a validator: nothing here proves a file conforms, and
// problems that need pages rebuilt (fonts that are not embedded, CMYK colour) stop the conversion.

const name = PDFName.of
const nameOf = (value: PDFObject | undefined): string | undefined => (value instanceof PDFName ? value.decodeText() : undefined)

function lookupDict(doc: PDFDocument, value: PDFObject | undefined): PDFDict | undefined {
  const found = value instanceof PDFRef ? doc.context.lookup(value) : value
  if (found instanceof PDFDict) return found
  if (found instanceof PDFStream) return found.dict
  return undefined
}

function fontIsEmbedded(doc: PDFDocument, font: PDFDict): boolean {
  const subtype = nameOf(font.get(name('Subtype')))
  if (subtype === 'Type3') return true
  let target: PDFDict | undefined = font
  if (subtype === 'Type0') {
    const descendants = doc.context.lookup(font.get(name('DescendantFonts')))
    target = descendants instanceof PDFArray ? lookupDict(doc, descendants.get(0)) : undefined
  }
  const descriptor = target ? lookupDict(doc, target.get(name('FontDescriptor'))) : undefined
  return !!descriptor && (descriptor.has(name('FontFile')) || descriptor.has(name('FontFile2')) || descriptor.has(name('FontFile3')))
}

/** The first thing that says what PDF/A level a file claims, in its XMP. */
function claimedLevel(doc: PDFDocument): string | null {
  const metadata = doc.catalog.lookup(name('Metadata'))
  if (!(metadata instanceof PDFRawStream)) return null
  const text = new TextDecoder('latin1').decode(metadata.contents)
  const part = /pdfaid:part(?:>|=")\s*(\d)/.exec(text)?.[1]
  const conformance = /pdfaid:conformance(?:>|=")\s*([A-Za-z])/.exec(text)?.[1]
  return part ? `PDF/A-${part}${(conformance ?? '').toLowerCase()}` : null
}

/** Looks through the file for what stops it being PDF/A-2b. */
export function checkPdfA(doc: PDFDocument, protectionRemoved: boolean): PdfAReport {
  const issues: PdfAIssue[] = []
  const add = (id: string, level: PdfAIssue['level'], message: string): void => {
    issues.push({ id, level, message })
  }

  const unembedded = new Set<string>()
  let lzw = 0
  let cmyk = 0
  let transparency = 0
  let launch = 0
  let withoutAppearance = 0
  let scripts = 0
  let attachments = 0
  for (const [, object] of liveObjects(doc)) {
    const dict = object instanceof PDFStream ? object.dict : object instanceof PDFDict ? object : undefined
    if (!dict) continue
    if (nameOf(dict.get(name('Type'))) === 'Font' && !fontIsEmbedded(doc, dict)) {
      unembedded.add(nameOf(dict.get(name('BaseFont')))?.replace(/^[A-Z]{6}\+/, '') ?? 'a font')
    }
    const filter = doc.context.lookup(dict.get(name('Filter')))
    if (nameOf(filter) === 'LZWDecode' || (filter instanceof PDFArray && filter.asArray().some((item) => nameOf(item) === 'LZWDecode'))) lzw++
    const space = doc.context.lookup(dict.get(name('ColorSpace')))
    if (nameOf(space) === 'DeviceCMYK') cmyk++
    if (dict.has(name('SMask')) || (nameOf(dict.get(name('BM'))) ?? 'Normal') !== 'Normal') transparency++
    const ca = dict.get(name('ca'))
    if (ca instanceof PDFNumber && ca.asNumber() < 1) transparency++
    if (nameOf(dict.get(name('S'))) === 'Launch') launch++
    if (nameOf(dict.get(name('S'))) === 'JavaScript') scripts++
    if (nameOf(dict.get(name('Type'))) === 'Annot' || dict.has(name('Subtype')) && dict.has(name('Rect'))) {
      const subtype = nameOf(dict.get(name('Subtype')))
      if (subtype && subtype !== 'Link' && subtype !== 'Popup' && !dict.has(name('AP'))) withoutAppearance++
    }
    if (nameOf(dict.get(name('Type'))) === 'Filespec') attachments++
  }

  if (unembedded.size > 0) {
    add('fonts', 'blocking', `${unembedded.size === 1 ? 'A font is' : `${unembedded.size} fonts are`} not embedded in the file (${[...unembedded].slice(0, 4).join(', ')}${unembedded.size > 4 ? ', …' : ''}). PDF/A needs every font inside the file, and Folio can’t embed fonts into existing pages.`)
  }
  if (cmyk > 0) add('cmyk', 'blocking', 'The file uses CMYK color, which needs a CMYK profile. Folio only adds an RGB profile, so it can’t convert this file.')
  if (lzw > 0) add('lzw', 'blocking', 'Some data is compressed with LZW, which PDF/A doesn’t allow. Re-export the PDF from its original app.')
  if (protectionRemoved || doc.context.trailerInfo.Encrypt) add('encryption', 'fixed', 'The file is password protected, which PDF/A doesn’t allow. Folio removes the protection during conversion.')
  if (scripts > 0) add('scripts', 'fixed', `The file contains ${scripts === 1 ? 'a script' : `${scripts} scripts`}, which PDF/A doesn’t allow. Folio removes ${scripts === 1 ? 'it' : 'them'} during conversion.`)
  if (launch > 0) add('launch', 'fixed', 'The file can launch other programs, which PDF/A doesn’t allow. Folio removes those actions during conversion.')
  if (attachments > 0) add('attachments', 'fixed', 'The file has attachments, which PDF/A-2 doesn’t allow unless they are PDF/A themselves. Folio removes them during conversion.')
  if (doc.catalog.has(name('NeedsRendering')) || doc.catalog.lookupMaybe(name('AcroForm'), PDFDict)?.has(name('XFA'))) {
    add('xfa', 'fixed', 'The file has an XFA form, which PDF/A doesn’t allow. Folio removes the XFA data during conversion, and the regular fields stay.')
  }
  if (withoutAppearance > 0) add('appearance', 'info', `${withoutAppearance} markup item${withoutAppearance === 1 ? ' has' : 's have'} no appearance of their own, which PDF/A requires. Open and save the document first, or flatten them.`)
  if (transparency > 0) add('transparency', 'info', 'The file uses transparency. That’s allowed in PDF/A-2 (it wasn’t in PDF/A-1).')

  const claimed = claimedLevel(doc)
  if (!claimed) add('xmp', 'fixed', 'The file doesn’t say it’s PDF/A. Folio adds the identification and metadata during conversion.')
  const hasIntent = doc.catalog.lookup(name('OutputIntents')) instanceof PDFArray
  if (!hasIntent) add('intent', 'fixed', 'The file has no color profile. Folio adds the sRGB profile during conversion.')
  return {
    issues,
    claimed,
    convertible: !issues.some((issue) => issue.level === 'blocking'),
    pages: doc.getPageCount()
  }
}

const xml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function isoDate(value: Date | undefined): string {
  return (value ?? new Date()).toISOString().replace(/\.\d+Z$/, 'Z')
}

/** Makes the file as PDF/A-2b as can be done without redrawing it. Returns what was changed. */
export function makePdfA(doc: PDFDocument, profile: Uint8Array): string[] {
  const changes: string[] = []
  const { context } = doc

  const removed = removeHiddenData(doc, { metadata: false, attachments: true, comments: false, scripts: true, appData: false, bookmarks: false })
  changes.push(...removed.removed.map((line) => `Removed ${line.charAt(0).toLowerCase()}${line.slice(1)}`))
  for (const [, object] of liveObjects(doc)) {
    const dict = object instanceof PDFStream ? object.dict : object instanceof PDFDict ? object : undefined
    if (!dict) continue
    // Actions that start other programs.
    if (nameOf(lookupDict(doc, dict.get(name('A')))?.get(name('S'))) === 'Launch') dict.delete(name('A'))
    // Every annotation that is drawn must print, and none may be hidden.
    if (dict.has(name('Subtype')) && dict.has(name('Rect')) && nameOf(dict.get(name('Type'))) !== 'Page') {
      const flags = dict.get(name('F'))
      const value = flags instanceof PDFNumber ? flags.asNumber() : 0
      const next = (value | 4) & ~(2 | 32)
      if (next !== value && nameOf(dict.get(name('Subtype'))) !== 'Popup') dict.set(name('F'), context.obj(next))
    }
  }
  const form = doc.catalog.lookupMaybe(name('AcroForm'), PDFDict)
  if (form?.delete(name('XFA'))) changes.push('Removed XFA form data')
  doc.catalog.delete(name('NeedsRendering'))
  doc.catalog.delete(name('Perms'))

  // Metadata: the Info dictionary and the XMP packet must say the same thing.
  const title = doc.getTitle() ?? ''
  const author = doc.getAuthor() ?? ''
  const subject = doc.getSubject() ?? ''
  const created = doc.getCreationDate() ?? new Date()
  const modified = new Date()
  doc.setProducer('Folio')
  doc.setCreator(doc.getCreator() ?? 'Folio')
  doc.setCreationDate(created)
  doc.setModificationDate(modified)
  const packet =
    `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">${title ? `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(title)}</rdf:li></rdf:Alt></dc:title>` : ''}${author ? `<dc:creator><rdf:Seq><rdf:li>${xml(author)}</rdf:li></rdf:Seq></dc:creator>` : ''}${subject ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xml(subject)}</rdf:li></rdf:Alt></dc:description>` : ''}</rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>Folio</pdf:Producer></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>${xml(doc.getCreator() ?? 'Folio')}</xmp:CreatorTool><xmp:CreateDate>${isoDate(created)}</xmp:CreateDate><xmp:ModifyDate>${isoDate(modified)}</xmp:ModifyDate><xmp:MetadataDate>${isoDate(modified)}</xmp:MetadataDate></rdf:Description>` +
    `</rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>`
  doc.catalog.set(name('Metadata'), context.register(context.stream(packet, { Type: 'Metadata', Subtype: 'XML' })))
  changes.push('Added PDF/A-2b identification and metadata')

  // The sRGB output intent, with the profile embedded.
  const profileRef = context.register(context.flateStream(profile, { N: 3 }))
  const intent = context.register(
    context.obj({
      Type: 'OutputIntent',
      S: 'GTS_PDFA1',
      OutputConditionIdentifier: PDFHexString.fromText('sRGB IEC61966-2.1'),
      Info: PDFHexString.fromText('sRGB IEC61966-2.1'),
      DestOutputProfile: profileRef
    })
  )
  doc.catalog.set(name('OutputIntents'), context.obj([intent]))
  changes.push('Added an sRGB color profile')

  // A file identifier is required.
  if (!context.trailerInfo.ID) {
    const id = PDFHexString.of([...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join(''))
    context.trailerInfo.ID = context.obj([id, id])
    changes.push('Added a unique file ID')
  }
  return changes
}
