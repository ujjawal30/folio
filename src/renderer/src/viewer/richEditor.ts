import { baseKeymap, selectAll } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { Fragment, Schema, Slice, type Mark, type Node as PMNode } from 'prosemirror-model'
import { EditorState, Plugin, TextSelection, type Command, type Transaction } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { defaultIndent, normalise, styleOf, type RichDoc, type RichList, type RichRun, type RunStyle } from '../store/richtext'
import { resolveFont, RISE_SHIFT, RISE_SIZE, useFonts } from './textFonts'

// The editor for a block of text: ProseMirror, with a document of paragraphs and one kind of mark that carries a stretch's style
// (font, size, weight, slant, underline, colour, raise). The page's zoom reaches it as the CSS variable --pdf-scale, so a size of 12
// points is drawn at calc(var(--pdf-scale) * 12px) and a zoom needs no new document.

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`

const STYLE_ATTRS = { family: { default: 'std:Helvetica' }, size: { default: 12 }, bold: { default: false }, italic: { default: false }, underline: { default: false }, color: { default: 0 }, rise: { default: 0 } }

function cssOf(style: RunStyle): string {
  const font = resolveFont({ family: style.family, bold: style.bold, italic: style.italic }, useFonts.getState().system)
  const size = style.rise !== 0 ? style.size * RISE_SIZE : style.size
  const parts = [
    `font-family:${font.css}`,
    `font-weight:${font.weight}`,
    `font-style:${font.style}`,
    `font-size:calc(var(--pdf-scale) * ${size}px)`,
    `color:${hex(style.color)}`
  ]
  if (style.underline) parts.push('text-decoration:underline')
  if (style.rise !== 0) parts.push(`vertical-align:calc(var(--pdf-scale) * ${style.rise * style.size * RISE_SHIFT}px)`)
  return parts.join(';')
}

export const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: {
      content: 'text*',
      group: 'block',
      attrs: { list: { default: null } },
      parseDOM: [{ tag: 'p' }],
      toDOM(node) {
        const list = node.attrs.list as RichList | null
        if (!list) return ['p', 0]
        // A list item: the text is indented and the marker is drawn in the space before it (see styles.css).
        const marker = cssOf(list.style)
        return ['p', { class: 'pm-list-item', 'data-marker': list.marker, style: `padding-left:calc(var(--pdf-scale) * ${list.indent}px);${marker}` }, 0]
      }
    },
    text: { group: 'inline' }
  },
  marks: {
    style: {
      attrs: STYLE_ATTRS,
      inclusive: true,
      parseDOM: [{ tag: 'span' }],
      toDOM: (mark) => ['span', { style: cssOf(mark.attrs as RunStyle) }, 0]
    }
  }
})

const styleMark = schema.marks.style

/** A mark for a style. */
const markOf = (style: RunStyle): Mark => styleMark.create({ family: style.family, size: style.size, bold: style.bold, italic: style.italic, underline: style.underline, color: style.color, rise: style.rise })

const styleFromMark = (mark: Mark): RunStyle => mark.attrs as RunStyle

/** A document as the editor holds it. Paragraphs with no text keep the style the next letter typed there should have. */
export function docToNode(doc: RichDoc, fallback: RunStyle): PMNode {
  const paragraphs = (doc.length > 0 ? doc : [{ runs: [] }]).map((paragraph) =>
    schema.nodes.paragraph.create(
      { list: paragraph.list ?? null },
      paragraph.runs.filter((run) => run.text.length > 0).map((run) => schema.text(run.text, [markOf(styleOf(run))]))
    )
  )
  void fallback
  return schema.nodes.doc.create(null, paragraphs)
}

/** What the editor holds, as a document. Text with no style mark takes `fallback`; a paragraph with no text keeps one empty run. */
export function nodeToDoc(node: PMNode, fallback: RunStyle): RichDoc {
  const paragraphs: RichDoc = []
  node.forEach((paragraph) => {
    const runs: RichRun[] = []
    paragraph.forEach((child) => {
      if (!child.isText || !child.text) return
      const mark = child.marks.find((candidate) => candidate.type === styleMark)
      runs.push({ ...(mark ? styleFromMark(mark) : fallback), text: child.text })
    })
    const list = (paragraph.attrs.list as RichList | null) ?? null
    paragraphs.push({ runs: runs.length > 0 ? runs : [{ ...(list ? list.style : fallback), text: '' }], list })
  })
  return normalise(paragraphs)
}

// --- Styles of the selection ----------------------------------------------------------------

export type Mixed<T> = T | null

/** The style at the selection: each value where all of it agrees, null where it does not. At a caret, the style of what is typed next. */
export function selectionStyle(state: EditorState, fallback: RunStyle): { [K in keyof RunStyle]: Mixed<RunStyle[K]> } {
  const found: RunStyle[] = []
  const { from, to, empty, $from } = state.selection
  if (empty) {
    const marks = state.storedMarks ?? $from.marks()
    const mark = marks.find((candidate) => candidate.type === styleMark)
    found.push(mark ? styleFromMark(mark) : fallback)
  } else {
    state.doc.nodesBetween(from, to, (node) => {
      if (node.isText) {
        const mark = node.marks.find((candidate) => candidate.type === styleMark)
        found.push(mark ? styleFromMark(mark) : fallback)
      }
    })
  }
  if (found.length === 0) found.push(fallback)
  const pick = <K extends keyof RunStyle>(key: K): Mixed<RunStyle[K]> => (found.every((style) => style[key] === found[0][key]) ? found[0][key] : null)
  return { family: pick('family'), size: pick('size'), bold: pick('bold'), italic: pick('italic'), underline: pick('underline'), color: pick('color'), rise: pick('rise') }
}

/** Changes the style of the selection (or, at a caret, of what is typed next). */
export function setStyle(view: EditorView, patch: Partial<RunStyle>, fallback: RunStyle): void {
  const { state } = view
  const { from, to, empty, $from } = state.selection
  let tr = state.tr
  if (empty) {
    const current = (state.storedMarks ?? $from.marks()).find((candidate) => candidate.type === styleMark)
    tr = tr.setStoredMarks([markOf({ ...(current ? styleFromMark(current) : fallback), ...patch })])
  } else {
    state.doc.nodesBetween(from, to, (node, position) => {
      if (!node.isText) return
      const start = Math.max(from, position)
      const end = Math.min(to, position + node.nodeSize)
      const mark = node.marks.find((candidate) => candidate.type === styleMark)
      tr = tr.addMark(start, end, markOf({ ...(mark ? styleFromMark(mark) : fallback), ...patch }))
    })
  }
  view.dispatch(tr)
  view.focus()
}

/** Turns bullets or numbers on for the paragraphs the selection touches, or off if they are all on already. */
export function toggleList(view: EditorView, kind: 'bullet' | 'number', fallback: RunStyle): void {
  const { state } = view
  const paragraphs: { pos: number; node: PMNode }[] = []
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
    if (node.type === schema.nodes.paragraph) paragraphs.push({ pos, node })
  })
  const allOn = paragraphs.length > 0 && paragraphs.every(({ node }) => (node.attrs.list as RichList | null)?.kind === kind)
  let tr = state.tr
  let number = 1
  for (const { pos, node } of paragraphs) {
    if (allOn) {
      tr = tr.setNodeMarkup(pos, undefined, { list: null })
      continue
    }
    const first = node.firstChild?.marks.find((candidate) => candidate.type === styleMark)
    const base = first ? styleFromMark(first) : fallback
    const style: RunStyle = { ...base, bold: false, italic: false, underline: false, rise: 0 }
    const existing = node.attrs.list as RichList | null
    tr = tr.setNodeMarkup(pos, undefined, { list: { kind, marker: kind === 'bullet' ? '•' : `${number}.`, style, indent: existing?.indent ?? defaultIndent(style.size) } as RichList })
    number++
  }
  view.dispatch(tr)
  view.focus()
}

/** Whether every paragraph the selection touches is a list item of this kind. */
export function listKindAtSelection(state: EditorState): 'bullet' | 'number' | 'none' | 'mixed' {
  const kinds = new Set<string>()
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
    if (node.type === schema.nodes.paragraph) kinds.add((node.attrs.list as RichList | null)?.kind ?? 'none')
  })
  return kinds.size === 1 ? ([...kinds][0] as 'bullet' | 'number' | 'none') : 'mixed'
}

// --- The view ------------------------------------------------------------------------------

export interface EditorHooks {
  /** The text changed. */
  onChange(doc: RichDoc): void
  /** Ctrl+Enter. */
  onCommit(): void
  /** Esc. */
  onCancel(): void
  /** The caret or selection moved (or the style at it changed). */
  onSelection(): void
}

/** The editor's view so that the Format text controls, which live in another part of the window, can reach it. */
let current: { view: EditorView; fallback: RunStyle } | null = null
const watchers = new Set<() => void>()

export const currentEditor = (): { view: EditorView; fallback: RunStyle } | null => current
/** Calls back when the editor appears, goes away, or its selection or style changes. */
export function watchEditor(listener: () => void): () => void {
  watchers.add(listener)
  return () => watchers.delete(listener)
}
const notify = (): void => watchers.forEach((listener) => listener())

/** Every piece of text has a style: text that arrives without one (typed in an empty paragraph, pasted) takes the style of the block. */
const keepStyled = (fallback: RunStyle): Plugin =>
  new Plugin({
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((transaction) => transaction.docChanged)) return null
      let tr: Transaction | null = null
      state.doc.descendants((node, pos) => {
        if (node.isText && !node.marks.some((candidate) => candidate.type === styleMark)) {
          tr ??= state.tr
          tr.addMark(pos, pos + node.nodeSize, markOf(fallback))
        }
      })
      return tr
    }
  })

/** Pasted text arrives as plain paragraphs in the style of the place it goes to. */
function pasteText(text: string, context: { marks(): readonly Mark[] }): Slice {
  const marks = context.marks().filter((candidate) => candidate.type === styleMark)
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => schema.nodes.paragraph.create(null, line ? schema.text(line, marks) : null))
  return new Slice(Fragment.from(paragraphs), 1, 1)
}

/** Enter: a new paragraph in the style of the one before, and in a list a new item; Enter on an empty item ends the list. */
const newParagraph: Command = (state, dispatch) => {
  const parent = state.selection.$from.parent
  const list = parent.attrs.list as RichList | null
  if (list && state.selection.empty && parent.content.size === 0) {
    if (dispatch) dispatch(state.tr.setNodeMarkup(state.selection.$from.before(), undefined, { list: null }))
    return true
  }
  if (!dispatch) return true
  let tr = state.tr
  const marks = state.storedMarks ?? state.selection.$from.marks()
  if (!state.selection.empty) tr = tr.deleteSelection()
  const at = tr.selection.from
  tr = tr.split(at, 1, [{ type: schema.nodes.paragraph, attrs: tr.doc.resolve(at).parent.attrs }])
  tr = tr.setStoredMarks(marks)
  dispatch(tr.scrollIntoView())
  return true
}

export function createEditor(host: HTMLElement, doc: RichDoc, fallback: RunStyle, hooks: EditorHooks): EditorView {
  const plugins = [
    history(),
    keepStyled(fallback),
    keymap({
      'Mod-z': undo,
      'Mod-y': redo,
      'Shift-Mod-z': redo,
      'Mod-b': () => (toggleStyle('bold', fallback), true),
      'Mod-i': () => (toggleStyle('italic', fallback), true),
      'Mod-u': () => (toggleStyle('underline', fallback), true),
      'Mod-Enter': () => (hooks.onCommit(), true),
      Escape: () => (hooks.onCancel(), true),
      Enter: newParagraph
    }),
    keymap(baseKeymap)
  ]
  const state = EditorState.create({ schema, doc: docToNode(doc, fallback), plugins })
  const view: EditorView = new EditorView(host, {
    state,
    attributes: { spellcheck: 'false', 'aria-label': 'Edit this text', 'data-text-editor': '' },
    clipboardTextParser: (text, $context) => pasteText(text, $context),
    dispatchTransaction(transaction) {
      const next = view.state.apply(transaction)
      view.updateState(next)
      if (transaction.docChanged) hooks.onChange(nodeToDoc(next.doc, fallback))
      if (transaction.docChanged || transaction.selectionSet || transaction.storedMarksSet) {
        hooks.onSelection()
        notify()
      }
    }
  })
  current = { view, fallback }
  notify()
  return view
}

export function destroyEditor(view: EditorView): void {
  if (current?.view === view) current = null
  view.destroy()
  notify()
}

/** Puts a different document into the editor (the text changed from outside, say by choosing which pages a header goes on). */
export function replaceEditorDoc(view: EditorView, doc: RichDoc, fallback: RunStyle): void {
  const state = EditorState.create({ schema, doc: docToNode(doc, fallback), plugins: view.state.plugins })
  view.updateState(state)
  if (current?.view === view) current = { view, fallback }
  notify()
}

/** Bold, italic or underline: on for the selection unless all of it has it already, in which case off. */
export function toggleStyle(key: 'bold' | 'italic' | 'underline', fallback: RunStyle): void {
  if (!current) return
  const style = selectionStyle(current.view.state, fallback)
  setStyle(current.view, { [key]: style[key] !== true }, fallback)
}

export const selectEverything = (view: EditorView): void => {
  selectAll(view.state, view.dispatch)
}

export const caretToEnd = (view: EditorView): void => {
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
}
