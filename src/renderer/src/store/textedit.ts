import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import type { ArtifactInfo, TextBlock, TextEdit } from '../engine/types'
import { engineFont, ensureLoaded, fontsReady, layoutRuns, matchFamily, resolveFont, useFonts, type StyledParagraph, type StyledRun } from '../viewer/textFonts'
import { runChange } from './pages'
import { guard } from './permissions'
import {
  defaultIndent,
  docFromBlock,
  docFromText,
  docKey,
  docText,
  firstStyle,
  mapStyles,
  normalise,
  numberMarker,
  styleOf,
  type RichDoc,
  type RunStyle
} from './richtext'
import { closeEditForm, useWorkspace } from './workspace'

// Editing a block of text on a page. The block is what the editor shows and the Format text section changes; when the
// edit is finished the text is laid out here and the engine replaces the block's lines (see the worker for how).

export type Align = 'left' | 'center' | 'right' | 'justify'

/** For a header, footer, watermark or Bates number: whether an edit goes to every page that carries it, and which pages those are. */
export interface ArtifactScope {
  info: ArtifactInfo
  scope: 'all' | 'page'
  /** Zero-based pages that carry it; null until they have been looked up. */
  pages: number[] | null
}

/** What is being edited: a block and the values the editor and the Format text controls currently hold for it. */
export interface TextSession {
  tabId: string
  /** The engine's id for the document when the edit began; the edit is about that version of it. */
  engineId: number
  page: number
  block: TextBlock
  /**
   * Where the text is set: the left edge and the width lines wrap at, and the first line's baseline (all in points).
   * (left, baseline) is also the point the text is turned about, so with an angle it is where the first line starts on the page.
   */
  left: number
  width: number
  baseline: number
  /** Degrees clockwise the text is turned. */
  angle: number
  /** The text with its styles (what the editor holds), and the same without them. */
  doc: RichDoc
  text: string
  /** The block's own style: that of most of its letters (and of all of it for a header, footer or number). */
  family: string
  bold: boolean
  italic: boolean
  underline: boolean
  size: number
  color: number
  align: Align
  /** The distance from one baseline to the next as a multiple of the size (1.2 is usual), the space left after a paragraph (points) and the letters' width as a multiple of the font's. */
  lineSpacing: number
  paragraphSpacing: number
  hscale: number
  /** The frame follows the width of the text (a line of text is not boxed out to the margin) until the user sets a width by hand. */
  autoWidth: boolean
  artifact?: ArtifactScope
  /** Text being added where the page had none: there is nothing to take out, and nothing is written if it stays empty. */
  isNew?: boolean
  /** The values the block started with, to tell whether anything changed. */
  initial: { doc: string; text: string; align: Align; lineSpacing: number; paragraphSpacing: number; hscale: number; left: number; width: number; baseline: number; angle: number }
}

type Patch = Partial<
  Pick<TextSession, 'text' | 'doc' | 'family' | 'bold' | 'italic' | 'underline' | 'size' | 'color' | 'align' | 'left' | 'width' | 'baseline' | 'angle' | 'autoWidth' | 'lineSpacing' | 'paragraphSpacing' | 'hscale'>
>

interface TextEditStore {
  session: TextSession | null
  busy: boolean
  begin(tabId: string, page: number, block: TextBlock, area: { left: number; width: number }): void
  /** Starts new text with its caret at a point (points from the page's top-left); `width` is where a drag set it, if it did. */
  beginNew(tabId: string, page: number, point: { x: number; y: number }, pageWidth: number, width?: number): void
  update(patch: Patch): void
  /** Chooses whether an edit of a header, footer, watermark or Bates number goes to every page or only this one. */
  setScope(scope: 'all' | 'page'): void
  cancel(): void
}

/** The text a template comes to on one page: {page}, {pages} and {date} filled in. ({bates} stays; only the stamping knows where it counts from.) */
export const expandTemplate = (template: string, page: number, pages: number): string =>
  template.replace(/\{pages\}/g, String(pages)).replace(/\{page\}/g, String(page + 1)).replace(/\{date\}/g, new Date().toLocaleDateString())

/** What the editor holds for a block at the start: for a header or footer across all pages, its template (so {page} can be edited); otherwise its text. */
const startText = (block: TextBlock, scope: 'all' | 'page'): string =>
  block.artifact && scope === 'all' && !block.artifact.template.includes('{bates}') ? block.artifact.template : block.text

/** What new text starts with: the format of the text added last (kept on this PC). */
interface TextDefaults {
  family: string
  size: number
  bold: boolean
  italic: boolean
  color: number
}

const DEFAULTS_KEY = 'folio.text-defaults'
const FALLBACK_DEFAULTS: TextDefaults = { family: 'std:Helvetica', size: 12, bold: false, italic: false, color: 0 }

function loadDefaults(): TextDefaults {
  try {
    const saved = JSON.parse(localStorage.getItem(DEFAULTS_KEY) ?? '{}') as Partial<TextDefaults>
    return {
      family: typeof saved.family === 'string' ? saved.family : FALLBACK_DEFAULTS.family,
      size: typeof saved.size === 'number' && saved.size >= 1 && saved.size <= 400 ? saved.size : FALLBACK_DEFAULTS.size,
      bold: saved.bold === true,
      italic: saved.italic === true,
      color: typeof saved.color === 'number' ? saved.color : FALLBACK_DEFAULTS.color
    }
  } catch {
    return FALLBACK_DEFAULTS
  }
}

/** The text being typed in the tab being looked at. */
export function useActiveSession(): TextSession | null {
  const activeTab = useWorkspace((s) => s.activeTabId)
  return useTextEdit((s) => (s.session && s.session.tabId === activeTab ? s.session : null))
}

export const useTextDefaults = create<TextDefaults>(() => loadDefaults())

function rememberDefaults(session: TextSession): void {
  const style = firstStyle(session.doc, { family: session.family, size: session.size, bold: session.bold, italic: session.italic, underline: false, color: session.color, rise: 0 })
  const next: TextDefaults = { family: style.family, size: style.size, bold: style.bold, italic: style.italic, color: style.color }
  useTextDefaults.setState(next)
  try {
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify(next))
  } catch {
    // The format still applies for this session.
  }
}

/** A one-line block with no text, standing in for the page text that is not there yet. */
function blankBlock(x: number, baseline: number, width: number, defaults: TextDefaults): TextBlock {
  const height = defaults.size * 1.2
  const top = baseline - defaults.size
  return {
    x,
    y: top,
    width,
    height,
    lines: [{ text: '', x, y: top, width, height, baseline }],
    paragraphs: [{ runs: [] }],
    text: '',
    fontName: defaults.family.replace(/^(std|sys):/, ''),
    size: defaults.size,
    bold: defaults.bold,
    italic: defaults.italic,
    color: defaults.color,
    align: 'left',
    pitch: height,
    angle: 0
  }
}

/** The style a block's text has as a whole (or a new one's defaults). */
export const baseStyle = (s: { family: string; size: number; bold: boolean; italic: boolean; underline: boolean; color: number }): RunStyle => ({
  family: s.family,
  size: s.size,
  bold: s.bold,
  italic: s.italic,
  underline: s.underline,
  color: s.color,
  rise: 0
})

/** The values the editor holds for a block, for the text it has now (`scope` says which text a header or footer starts with). */
function makeSession(tabId: string, page: number, block: TextBlock, area: { left: number; width: number }, scope: 'all' | 'page'): TextSession {
  const system = useFonts.getState().system
  const family = matchFamily(block.fontName, system)
  const base = baseStyle({ family, size: Math.round(block.size * 10) / 10, bold: block.bold, italic: block.italic, underline: false, color: block.color })
  const template = startText(block, scope)
  const doc: RichDoc = block.artifact || template !== block.text ? docFromText(template, base) : docFromBlock(block, system)
  const lineSpacing = Math.min(3, Math.max(0.8, Math.round((block.pitch / Math.max(block.size, 1)) * 100) / 100))
  const info = useWorkspace.getState().documents[tabId]
  const text = docText(doc)
  const initial = { doc: docKey(doc), text, align: block.align as Align, lineSpacing, paragraphSpacing: 0, hscale: 1, left: area.left, width: area.width, baseline: block.lines[0].baseline, angle: block.angle }
  return {
    tabId,
    engineId: info?.engineId ?? -1,
    page,
    block,
    left: area.left,
    width: area.width,
    baseline: initial.baseline,
    angle: block.angle,
    doc,
    text,
    ...base,
    align: block.align,
    lineSpacing,
    paragraphSpacing: 0,
    hscale: 1,
    autoWidth: block.lines.length === 1,
    initial
  }
}

let beginTicket = 0

export const useTextEdit = create<TextEditStore>((set, get) => ({
  session: null,
  busy: false,
  beginNew: (tabId, page, point, pageWidth, width) => {
    closeEditForm(tabId)
    const defaults = useTextDefaults.getState()
    // The caret sits at the click: the baseline is a little below it, so the line is centred on the point.
    const baseline = point.y + defaults.size * 0.35
    const left = Math.min(Math.max(point.x, 0), Math.max(0, pageWidth - 40))
    const fixed = width !== undefined
    const room = fixed ? width : Math.max(40, pageWidth - 24 - left)
    const block = blankBlock(left, baseline, room, defaults)
    const base = baseStyle({ ...defaults, underline: false })
    const doc: RichDoc = [{ runs: [{ ...base, text: '' }] }]
    const info = useWorkspace.getState().documents[tabId]
    const initial = { doc: docKey(doc), text: '', align: 'left' as Align, lineSpacing: 1.2, paragraphSpacing: 0, hscale: 1, left, width: room, baseline, angle: 0 }
    set({
      session: {
        tabId,
        engineId: info?.engineId ?? -1,
        page,
        block,
        left,
        width: room,
        baseline,
        angle: 0,
        doc,
        text: '',
        ...base,
        align: 'left',
        lineSpacing: 1.2,
        paragraphSpacing: 0,
        hscale: 1,
        autoWidth: !fixed,
        isNew: true,
        initial
      }
    })
  },
  begin: (tabId, page, block, area) => {
    const ticket = ++beginTicket
    // The block's font is matched against the installed fonts, so they have to be listed first (a click soon after the Edit tool
    // opens would otherwise match nothing and fall back to Helvetica). A later click supersedes one that is still waiting.
    if (useFonts.getState().state !== 'ready') {
      void fontsReady().then(() => {
        if (ticket === beginTicket) get().begin(tabId, page, block, area)
      })
      return
    }
    closeEditForm(tabId)
    const session = makeSession(tabId, page, block, area, 'all')
    const artifact: ArtifactScope | undefined = block.artifact ? { info: block.artifact, scope: 'all', pages: null } : undefined
    set({ session: { ...session, artifact } })
    if (artifact) {
      const info = useWorkspace.getState().documents[tabId]
      if (info) {
        void getEngine()
          .findArtifactPages(info.engineId, artifact.info.id)
          .then(
            (pages) => {
              const now = get().session
              if (now && now.block === block && now.artifact) set({ session: { ...now, artifact: { ...now.artifact, pages } } })
            },
            () => undefined
          )
      }
    }
  },
  update: (patch) =>
    set((state) => {
      const current = state.session
      if (!current) return state
      const next: TextSession = { ...current, ...patch }
      if (patch.doc) {
        next.text = docText(patch.doc)
      } else if (patch.text !== undefined && patch.text !== current.text) {
        next.doc = docFromText(patch.text, baseStyle(next))
      } else {
        // The frame's corners make the text bigger or smaller: every size in it follows.
        if (patch.size !== undefined && Math.abs(patch.size - current.size) > 1e-6 && current.size > 0) {
          const factor = patch.size / current.size
          next.doc = mapStyles(next.doc, (style) => ({ size: Math.min(400, Math.max(1, Math.round(style.size * factor * 10) / 10)) }))
        }
        // A change of font, weight, slant or colour for the block as a whole.
        const whole: Partial<RunStyle> = {}
        if (patch.family !== undefined) whole.family = patch.family
        if (patch.bold !== undefined) whole.bold = patch.bold
        if (patch.italic !== undefined) whole.italic = patch.italic
        if (patch.underline !== undefined) whole.underline = patch.underline
        if (patch.color !== undefined) whole.color = patch.color
        if (Object.keys(whole).length > 0) next.doc = mapStyles(next.doc, () => whole)
        next.text = docText(next.doc)
      }
      return { session: next }
    }),
  setScope: (scope) =>
    set((state) => {
      const { session } = state
      if (!session?.artifact || session.artifact.scope === scope) return state
      // The text follows the scope: a template across all pages, what this page shows for this page. Typed changes are kept.
      const was = startText(session.block, session.artifact.scope)
      const now = startText(session.block, scope)
      const edited = session.text !== was
      const text = !edited ? now : scope === 'page' ? expandTemplate(session.text, session.page, useWorkspace.getState().documents[session.tabId]?.pages.length ?? 1) : session.text
      const doc = docFromText(text, baseStyle(session))
      return { session: { ...session, doc, text, artifact: { ...session.artifact, scope }, initial: { ...session.initial, text: now, doc: docKey(docFromText(now, baseStyle(session))) } } }
    }),
  cancel: () => set({ session: null })
}))

const GEOMETRY = ['left', 'width', 'baseline', 'angle', 'lineSpacing', 'paragraphSpacing', 'hscale'] as const

export const isChanged = (session: TextSession): boolean =>
  docKey(session.doc) !== session.initial.doc ||
  session.align !== session.initial.align ||
  GEOMETRY.some((key) => Math.abs((session[key] as number) - (session.initial[key] as number)) > 0.005)

/** Where a block's text is set: its own width, but a single left-aligned line may run on up to the next thing on its line or the page margin. */
export function editArea(block: TextBlock, others: TextBlock[], pageWidth: number): { left: number; width: number } {
  if (block.angle !== 0) return { left: block.x, width: block.width }
  if (block.artifact && block.lines.length === 1) {
    // A header, footer or number keeps its margin on both sides, so what is typed has room and stays against the edge it was placed on.
    const margin = block.align === 'left' ? block.x : block.align === 'right' ? pageWidth - (block.x + block.width) : 24
    const room = Math.max(block.width, pageWidth - 2 * Math.max(margin, 0))
    return { left: block.align === 'right' ? block.x + block.width - room : block.align === 'left' ? block.x : (pageWidth - room) / 2, width: room }
  }
  if (block.lines.length > 1 || block.align !== 'left') {
    // The editor measures letters without kerning, as the file's own positions rarely do, so a line that fills the block would
    // break earlier than it did. A little room keeps the lines where they were until the text is changed.
    const slack = Math.min(block.width * 0.03 + 1, 12)
    return { left: block.align === 'right' ? block.x - slack : block.align === 'center' ? block.x - slack / 2 : block.x, width: block.width + slack }
  }
  const blockers = others
    .filter((other) => other !== block && other.angle === 0 && other.x > block.x + block.width * 0.5 && other.y < block.y + block.height && other.y + other.height > block.y)
    .map((other) => other.x - block.size * 0.5)
  const limit = Math.min(pageWidth - 24, ...blockers)
  return { left: block.x, width: Math.max(block.width, limit - block.x) }
}

interface Values {
  doc: RichDoc
  left: number
  width: number
  baseline: number
  angle: number
}

/** A document ready to measure and lay out: every run's face resolved (and loaded). */
export function styledNow(doc: RichDoc): StyledParagraph[] {
  const system = useFonts.getState().system
  const run = (text: string, style: RunStyle): StyledRun => ({ text, font: resolveFont({ family: style.family, bold: style.bold, italic: style.italic }, system), size: style.size, color: style.color, underline: style.underline, rise: style.rise })
  const paragraphs: StyledParagraph[] = doc.map((paragraph) => ({
    runs: paragraph.runs.map((r) => run(r.text, r)),
    list: paragraph.list ? { marker: run(paragraph.list.marker, paragraph.list.style), indent: paragraph.list.indent } : null
  }))
  return paragraphs
}

/** The same, once every face it needs has been loaded. */
export async function styledParagraphs(doc: RichDoc): Promise<StyledParagraph[]> {
  const paragraphs = styledNow(doc)
  const loads = new Set<Promise<void>>()
  for (const paragraph of paragraphs) for (const r of [...paragraph.runs, ...(paragraph.list ? [paragraph.list.marker] : [])]) loads.add(ensureLoaded(r.font))
  await Promise.all(loads)
  return paragraphs
}

/** The engine's edit for one block: its old lines, and the text laid out in the new box. */
async function buildEdit(session: TextSession, page: number, block: TextBlock, values: Values, artifact: ArtifactInfo | undefined): Promise<TextEdit> {
  const empty = values.doc.every((paragraph) => paragraph.runs.every((run) => run.text.trim() === ''))
  const paragraphs = await styledParagraphs(values.doc)
  const laid = empty
    ? { lines: [], fonts: [] }
    : layoutRuns(paragraphs, {
        left: values.left,
        width: values.width,
        align: session.align,
        ratio: session.lineSpacing,
        baseline: values.baseline,
        hscale: session.hscale,
        spaceAfter: session.paragraphSpacing,
        emptySize: session.size
      })
  const fonts = laid.fonts.map(engineFont)
  const fallback = resolveFont({ family: session.family, bold: session.bold, italic: session.italic }, useFonts.getState().system)
  await ensureLoaded(fallback)
  return {
    page,
    remove: session.isNew ? [] : block.lines.map((line) => ({ x: line.x, y: line.y, width: line.width, height: line.height })),
    oldAngle: block.angle,
    angle: values.angle,
    oldPivot: { x: block.x, y: block.lines[0].baseline },
    pivot: { x: values.left, y: values.baseline },
    artifact,
    lines: laid.lines,
    fonts,
    font: fonts[0] ?? engineFont(fallback),
    size: session.size,
    color: session.color,
    underline: false
  }
}

/** What can be changed about a block that is not being typed in: where it is, how it is set and what it looks like. */
export type BlockPatch = Partial<Pick<TextSession, 'left' | 'width' | 'baseline' | 'angle' | 'align' | 'lineSpacing' | 'paragraphSpacing' | 'hscale'>> & {
  remove?: boolean
  /** Makes the block this size by scaling every size in it (a block scaled with its frame). */
  size?: number
  /** Sets every run to this size. */
  setSize?: number
  family?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  color?: number
  rise?: -1 | 0 | 1
  /** Turns every paragraph into a bullet or numbered item (numbers from `listStart`), or takes the markers away. */
  list?: 'bullet' | 'number' | 'none'
  listStart?: number
}

/** The values the editor would hold for a block (the same as `begin` gives), without starting an edit. */
export const sessionFor = (tabId: string, page: number, block: TextBlock, area: { left: number; width: number }): TextSession => makeSession(tabId, page, block, area, 'page')

/** A document with the list markers set (or taken away) on every paragraph. */
export function withList(doc: RichDoc, kind: 'bullet' | 'number' | 'none', start = 1): RichDoc {
  if (kind === 'none') return doc.map((paragraph) => ({ ...paragraph, list: null }))
  return doc.map((paragraph, index) => {
    const first = paragraph.runs.find((run) => run.text.length > 0) ?? paragraph.runs[0]
    const style = first ? { ...styleOf(first), bold: false, italic: false, underline: false, rise: 0 as const } : { family: 'std:Helvetica', size: 12, bold: false, italic: false, underline: false, color: 0, rise: 0 as const }
    return { ...paragraph, list: { kind, marker: kind === 'bullet' ? '•' : numberMarker(start + index), style, indent: paragraph.list?.indent ?? defaultIndent(style.size) } }
  })
}

/** The engine's edit that changes a block as the patch says (or takes it out), keeping the text it has. */
export async function rewriteBlock(tabId: string, page: number, block: TextBlock, area: { left: number; width: number }, patch: BlockPatch): Promise<TextEdit> {
  const { remove, size, setSize, family, bold, italic, underline, color, rise, list, listStart, ...values } = patch
  const session: TextSession = { ...sessionFor(tabId, page, block, area), ...values }
  let doc = session.doc
  if (size !== undefined && session.size > 0 && Math.abs(size - session.size) > 1e-6) {
    const factor = size / session.size
    doc = mapStyles(doc, (style) => ({ size: Math.min(400, Math.max(1, Math.round(style.size * factor * 10) / 10)) }))
    session.size = size
  }
  if (setSize !== undefined) {
    doc = mapStyles(doc, () => ({ size: setSize }))
    session.size = setSize
  }
  const whole: Partial<RunStyle> = {}
  if (family !== undefined) whole.family = family
  if (bold !== undefined) whole.bold = bold
  if (italic !== undefined) whole.italic = italic
  if (underline !== undefined) whole.underline = underline
  if (color !== undefined) whole.color = color
  if (rise !== undefined) whole.rise = rise
  if (Object.keys(whole).length > 0) {
    doc = mapStyles(doc, () => whole)
    Object.assign(session, whole)
  }
  if (list) doc = withList(doc, list, listStart)
  return buildEdit(session, page, block, { doc: remove ? [{ runs: [] }] : normalise(doc), left: session.left, width: session.width, baseline: session.baseline, angle: session.angle }, block.artifact)
}

/** Writes the edit to the document (one undo step) and ends the session. A session with no change just ends. */
export async function commitText(): Promise<boolean> {
  const { session, busy } = useTextEdit.getState()
  if (!session) return true
  // Already being written (a second click while it works): nothing more to do here.
  if (busy) return false
  // The document was closed, reloaded or undone since the edit began: the block it was about is gone, so there is nothing to write.
  const current = useWorkspace.getState().documents[session.tabId]
  if (!current || current.engineId !== session.engineId) {
    useTextEdit.getState().cancel()
    return true
  }
  // New text that was never typed leaves nothing behind.
  if (!isChanged(session) || (session.isNew && session.text.trim() === '')) {
    useTextEdit.getState().cancel()
    return true
  }
  if (!guard(session.tabId, 'modify')) return false
  useTextEdit.setState({ busy: true })
  try {
    const info = useWorkspace.getState().documents[session.tabId]
    const pageCount = info?.pages.length ?? 1
    const { block, artifact } = session
    const textChanged = session.text !== session.initial.text
    const everywhere = artifact?.scope === 'all'
    // What an edited header or footer says on a page: the typed template with that page's number and so on filled in. Untouched text stays as the page has it.
    const textFor = (own: string, page: number): string => (!textChanged ? own : artifact ? expandTemplate(session.text, page, pageCount) : session.text)
    // The template a changed header or footer carries from now on, so a later edit across pages starts from what was typed.
    const stamp: ArtifactInfo | undefined = artifact ? { ...artifact.info, template: textChanged && everywhere && !artifact.info.template.includes('{bates}') ? session.text : artifact.info.template } : undefined
    // A header, footer or number is in one style, so what it says is all the editor's text has to give.
    const docFor = (text: string): RichDoc => docFromText(text, baseStyle(session))

    const edits: TextEdit[] = [
      await buildEdit(session, session.page, block, { doc: artifact ? docFor(textFor(block.text, session.page)) : normalise(session.doc), left: session.left, width: session.width, baseline: session.baseline, angle: session.angle }, stamp)
    ]
    if (artifact && everywhere && info) {
      // The same change on every other page that carries it, each page keeping its own numbers and its own place.
      const pages = artifact.pages ?? (await getEngine().findArtifactPages(info.engineId, artifact.info.id))
      for (const page of pages) {
        if (page === session.page) continue
        const other = (await getEngine().getTextBlocks(info.engineId, page)).find((candidate) => candidate.artifact?.id === artifact.info.id)
        const size = info.pages[page]
        if (!other || !size) continue
        const area = editArea(other, [], size.width)
        edits.push(
          await buildEdit(
            session,
            page,
            other,
            {
              // Bates numbers count per page, so typing over one changes only this page's text.
              doc: docFor(artifact.info.template.includes('{bates}') ? other.text : textFor(other.text, page)),
              left: area.left + (session.left - session.initial.left),
              width: area.width + (session.width - session.initial.width),
              baseline: other.lines[0].baseline + (session.baseline - session.initial.baseline),
              angle: session.angle
            },
            { ...stamp!, kind: other.artifact!.kind }
          )
        )
      }
    }

    let notes: string[] = []
    const error = await runChange(session.tabId, 'Edit text', async (before, pwd) => {
      const result = await getEngine().editText({ data: before, password: pwd.password }, edits)
      notes = result.notes
      return { data: result.data, password: pwd.password }
    })
    if (error) {
      useWorkspace.getState().notify('error', `Couldn’t edit the text. Try again. (${error.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')})`)
      return false
    }
    for (const note of notes) useWorkspace.getState().notify('warning', note)
    if (session.isNew) rememberDefaults(session)
    useTextEdit.getState().cancel()
    return true
  } catch (error) {
    useWorkspace.getState().notify('error', `Couldn’t edit the text. Try again. (${error instanceof Error ? error.message : String(error)})`)
    return false
  } finally {
    useTextEdit.setState({ busy: false })
  }
}

// An edit belongs to one version of one document. When that document is closed, replaced or changed by Undo or Redo, the edit ends,
// so it cannot hold the editor (a click elsewhere would try to write it first and fail).
useWorkspace.subscribe((state) => {
  const { session, busy } = useTextEdit.getState()
  if (!session || busy) return
  const info = state.documents[session.tabId]
  if (!info || info.engineId !== session.engineId) useTextEdit.getState().cancel()
})
