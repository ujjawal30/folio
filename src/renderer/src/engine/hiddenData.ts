import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRef,
  PDFStream,
  type PDFContext,
  type PDFObject
} from 'pdf-lib'
import type { HiddenInspection, HiddenOptions } from './types'

// Finding and removing the parts of a PDF that are not on the page but still travel with it:
// document information, XMP metadata, attachments, comments, scripts, bookmarks and private
// application data. PDFium cannot reach most of these (and leaves deleted objects in the
// file), so this works on the file structure directly.

const name = PDFName.of

const ANNOTATION_KEEP = new Set(['Link', 'Widget', 'Redact'])
const NOT_A_COMMENT = new Set(['Link', 'Widget', 'Redact', 'Popup'])

/** Tags (such as "12 0 R") of every object that can be reached from the document's roots. */
function reachableTags(context: PDFContext): Set<string> {
  const seen = new Set<string>()
  const stack: (PDFObject | undefined)[] = []
  const { Root, Info, Encrypt } = context.trailerInfo
  stack.push(Root, Info, Encrypt)
  while (stack.length > 0) {
    const item = stack.pop()
    if (item instanceof PDFRef) {
      if (seen.has(item.tag)) continue
      seen.add(item.tag)
      stack.push(context.lookup(item))
    } else if (item instanceof PDFStream) {
      stack.push(item.dict)
    } else if (item instanceof PDFDict) {
      for (const value of item.values()) stack.push(value)
    } else if (item instanceof PDFArray) {
      for (let index = 0; index < item.size(); index++) stack.push(item.get(index))
    }
  }
  return seen
}

/** Every indirect object that can be reached from the document's roots, as a snapshot that is safe to change while looping. */
export function liveObjects(doc: PDFDocument): [PDFRef, PDFObject][] {
  const live = reachableTags(doc.context)
  return doc.context.enumerateIndirectObjects().filter(([ref]) => live.has(ref.tag))
}

/** Deletes every object nothing points to any more. Returns how many were deleted. */
export function pruneUnreachable(doc: PDFDocument): number {
  const { context } = doc
  const live = reachableTags(context)
  const unreachable = context.enumerateIndirectObjects().filter(([ref]) => !live.has(ref.tag))
  for (const [ref] of unreachable) context.delete(ref)
  return unreachable.length
}

/** Every dictionary of the live objects, including dictionaries nested inside others. */
function* liveDictionaries(doc: PDFDocument): Generator<PDFDict> {
  const { context } = doc
  const live = reachableTags(context)
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!live.has(ref.tag)) continue
    const stack: (PDFObject | undefined)[] = [object]
    while (stack.length > 0) {
      const item = stack.pop()
      if (item instanceof PDFStream) {
        stack.push(item.dict)
      } else if (item instanceof PDFDict) {
        yield item
        for (const value of item.values()) if (!(value instanceof PDFRef)) stack.push(value)
      } else if (item instanceof PDFArray) {
        for (let index = 0; index < item.size(); index++) {
          const value = item.get(index)
          if (!(value instanceof PDFRef)) stack.push(value)
        }
      }
    }
  }
}

const nameOf = (value: PDFObject | undefined): string | undefined =>
  value instanceof PDFName ? value.decodeText() : undefined

function isJavaScriptAction(doc: PDFDocument, value: PDFObject | undefined): boolean {
  const action = value instanceof PDFRef ? doc.context.lookup(value) : value
  return action instanceof PDFDict && nameOf(doc.context.lookup(action.get(name('S')))) === 'JavaScript'
}

function annotationSubtype(doc: PDFDocument, annotation: PDFObject | undefined): string | undefined {
  const dict = annotation instanceof PDFRef ? doc.context.lookup(annotation) : annotation
  return dict instanceof PDFDict ? nameOf(doc.context.lookup(dict.get(name('Subtype')))) : undefined
}

function pageDictionaries(doc: PDFDocument): PDFDict[] {
  const pages: PDFDict[] = []
  for (const dict of liveDictionaries(doc)) if (nameOf(dict.get(name('Type'))) === 'Page') pages.push(dict)
  return pages
}

/** The entries of a name or number tree that stores one object per leaf, counted. */
function countTreeLeaves(doc: PDFDocument, root: PDFObject | undefined, leafKey: 'Names' | 'Nums'): number {
  let count = 0
  const visited = new Set<PDFDict>()
  const stack: (PDFObject | undefined)[] = [root]
  while (stack.length > 0) {
    const node = doc.context.lookup(stack.pop())
    if (!(node instanceof PDFDict) || visited.has(node)) continue
    visited.add(node)
    const leaves = doc.context.lookup(node.get(name(leafKey)))
    if (leaves instanceof PDFArray) count += Math.floor(leaves.size() / 2)
    const kids = doc.context.lookup(node.get(name('Kids')))
    if (kids instanceof PDFArray) for (let index = 0; index < kids.size(); index++) stack.push(kids.get(index))
  }
  return count
}

function countOutlineItems(doc: PDFDocument, outlines: PDFObject | undefined): number {
  const root = doc.context.lookup(outlines)
  if (!(root instanceof PDFDict)) return 0
  let count = 0
  const visited = new Set<PDFDict>()
  const stack: (PDFObject | undefined)[] = [root.get(name('First'))]
  while (stack.length > 0) {
    const item = doc.context.lookup(stack.pop())
    if (!(item instanceof PDFDict) || visited.has(item)) continue
    visited.add(item)
    count++
    stack.push(item.get(name('First')), item.get(name('Next')))
  }
  return count
}

function infoDictionary(doc: PDFDocument): PDFDict | undefined {
  const info = doc.context.lookup(doc.context.trailerInfo.Info)
  return info instanceof PDFDict ? info : undefined
}

function catalogOf(doc: PDFDocument): PDFDict {
  return doc.catalog
}

function namesDictionary(doc: PDFDocument): PDFDict | undefined {
  const names = doc.context.lookup(catalogOf(doc).get(name('Names')))
  return names instanceof PDFDict ? names : undefined
}

/** Counts what each kind of hidden information has in the file. */
export function inspectHiddenData(doc: PDFDocument): HiddenInspection {
  const inspection: HiddenInspection = {
    infoFields: infoDictionary(doc)?.keys().length ?? 0,
    xmp: 0,
    attachments: 0,
    comments: 0,
    scripts: 0,
    appData: 0,
    bookmarks: countOutlineItems(doc, catalogOf(doc).get(name('Outlines')))
  }
  const names = namesDictionary(doc)
  inspection.attachments += countTreeLeaves(doc, names?.get(name('EmbeddedFiles')), 'Names')

  for (const dict of liveDictionaries(doc)) {
    if (dict.has(name('Metadata'))) inspection.xmp++
    if (dict.has(name('PieceInfo'))) inspection.appData++
    if (dict.has(name('Thumb'))) inspection.appData++
    if (nameOf(dict.get(name('S'))) === 'JavaScript') inspection.scripts++
  }
  for (const page of pageDictionaries(doc)) {
    const annotations = doc.context.lookup(page.get(name('Annots')))
    if (!(annotations instanceof PDFArray)) continue
    for (let index = 0; index < annotations.size(); index++) {
      const subtype = annotationSubtype(doc, annotations.get(index))
      if (subtype === 'FileAttachment') inspection.attachments++
      else if (subtype && !NOT_A_COMMENT.has(subtype)) inspection.comments++
    }
  }
  return inspection
}

export interface HiddenRemoval {
  /** One line per kind of information that was found and removed. */
  removed: string[]
}

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/** Removes the chosen kinds of hidden information from an opened document. */
export function removeHiddenData(doc: PDFDocument, options: HiddenOptions): HiddenRemoval {
  const removed: string[] = []
  const before = inspectHiddenData(doc)
  const catalog = catalogOf(doc)

  if (options.metadata) {
    const info = infoDictionary(doc)
    if (info) for (const key of info.keys()) info.delete(key)
    let streams = 0
    for (const dict of [...liveDictionaries(doc)]) if (dict.delete(name('Metadata'))) streams++
    if (before.infoFields > 0) removed.push(`Document information (${plural(before.infoFields, 'field')})`)
    if (streams > 0) removed.push(`Additional metadata (${plural(streams, 'item')})`)
  }

  if (options.attachments) {
    namesDictionary(doc)?.delete(name('EmbeddedFiles'))
    for (const dict of [...liveDictionaries(doc)]) dict.delete(name('AF'))
    // File attachment annotations are removed with the other annotations below.
    removeAnnotations(doc, (subtype) => subtype === 'FileAttachment')
    if (before.attachments > 0) removed.push(`Attachments (${before.attachments})`)
  }

  if (options.comments) {
    removeAnnotations(doc, (subtype) => !ANNOTATION_KEEP.has(subtype))
    if (before.comments > 0) removed.push(`Comments and markup (${before.comments})`)
  }

  if (options.scripts) {
    namesDictionary(doc)?.delete(name('JavaScript'))
    removeScripts(doc)
    if (before.scripts > 0) removed.push(`Scripts (${plural(before.scripts, 'action')})`)
  }

  if (options.appData) {
    let items = 0
    for (const dict of [...liveDictionaries(doc)]) {
      if (dict.delete(name('PieceInfo'))) items++
      if (dict.delete(name('Thumb'))) items++
      dict.delete(name('LastModified'))
    }
    if (items > 0) removed.push(`Hidden application data (${plural(items, 'item')})`)
  }

  if (options.bookmarks) {
    catalog.delete(name('Outlines'))
    if (nameOf(catalog.get(name('PageMode'))) === 'UseOutlines') catalog.set(name('PageMode'), name('UseNone'))
    if (before.bookmarks > 0) removed.push(`Bookmarks (${before.bookmarks})`)
  }

  pruneUnreachable(doc)
  return { removed }
}

/** Takes the annotations that `remove` picks (by subtype) out of every page, and the popups that belonged to them. */
function removeAnnotations(doc: PDFDocument, remove: (subtype: string) => boolean): void {
  for (const page of pageDictionaries(doc)) {
    const annotations = doc.context.lookup(page.get(name('Annots')))
    if (!(annotations instanceof PDFArray)) continue
    const keep: PDFObject[] = []
    let dropped = 0
    for (let index = 0; index < annotations.size(); index++) {
      const entry = annotations.get(index)
      const subtype = annotationSubtype(doc, entry)
      if (subtype && (remove(subtype) || (subtype === 'Popup' && remove('Text')))) dropped++
      else keep.push(entry)
    }
    if (dropped > 0) page.set(name('Annots'), doc.context.obj(keep))
  }
}

/** Drops every JavaScript action: the open action, link and field actions, and additional actions. */
function removeScripts(doc: PDFDocument): void {
  const catalog = catalogOf(doc)
  if (isJavaScriptAction(doc, catalog.get(name('OpenAction')))) catalog.delete(name('OpenAction'))
  for (const dict of [...liveDictionaries(doc)]) {
    if (isJavaScriptAction(doc, dict.get(name('A')))) dict.delete(name('A'))
    const additional = doc.context.lookup(dict.get(name('AA')))
    if (additional instanceof PDFDict) {
      for (const key of additional.keys()) {
        if (isJavaScriptAction(doc, additional.get(key))) additional.delete(key)
      }
      if (additional.keys().length === 0) dict.delete(name('AA'))
    }
  }
}

/**
 * Takes form fields out of the form once none of their widgets is on a page (their widgets were
 * removed with a redaction), so the value a field held does not stay in the file.
 */
export function removeOrphanFields(doc: PDFDocument): number {
  const { context } = doc
  const form = context.lookup(catalogOf(doc).get(name('AcroForm')))
  if (!(form instanceof PDFDict)) return 0
  const fields = context.lookup(form.get(name('Fields')))
  if (!(fields instanceof PDFArray)) return 0

  const onPage = new Set<string>()
  for (const page of pageDictionaries(doc)) {
    const annotations = context.lookup(page.get(name('Annots')))
    if (!(annotations instanceof PDFArray)) continue
    for (let index = 0; index < annotations.size(); index++) {
      const entry = annotations.get(index)
      if (entry instanceof PDFRef) onPage.add(entry.tag)
    }
  }

  const gone = new Set<string>()
  const prune = (list: PDFArray): void => {
    for (let index = list.size() - 1; index >= 0; index--) {
      const entry = list.get(index)
      const field = context.lookup(entry)
      if (!(field instanceof PDFDict)) continue
      const kids = context.lookup(field.get(name('Kids')))
      const orphan = kids instanceof PDFArray
        ? (prune(kids), kids.size() === 0)
        : nameOf(field.get(name('Subtype'))) === 'Widget' && entry instanceof PDFRef && !onPage.has(entry.tag)
      if (orphan) {
        if (entry instanceof PDFRef) gone.add(entry.tag)
        list.remove(index)
      }
    }
  }
  prune(fields)

  // The calculation order must not keep a removed field alive.
  const order = context.lookup(form.get(name('CO')))
  if (order instanceof PDFArray && gone.size > 0) {
    for (let index = order.size() - 1; index >= 0; index--) {
      const entry = order.get(index)
      if (entry instanceof PDFRef && gone.has(entry.tag)) order.remove(index)
    }
  }
  return gone.size
}

export async function loadForCleaning(bytes: ArrayBuffer): Promise<PDFDocument> {
  // updateMetadata: false stops the library stamping its own producer and dates on the file.
  return PDFDocument.load(bytes, { updateMetadata: false })
}

export async function saveCleaned(doc: PDFDocument): Promise<ArrayBuffer> {
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}
