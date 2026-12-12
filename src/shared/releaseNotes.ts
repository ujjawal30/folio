/**
 * Converts GitHub release notes (HTML from Atom feeds, Markdown from latest.yml, or plain text) into clean
 * Markdown and parses that Markdown into structured blocks for safe rendering in the update dialog.
 */

export type ReleaseNoteEntry = {
  version?: string | null
  note?: string | null
}

export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'del'; children: InlineNode[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: InlineNode[] }
  | { type: 'break' }

export interface ListItemBlock {
  children: ReleaseNoteBlock[]
}

export type ReleaseNoteBlock =
  | { type: 'heading'; level: number; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'list'; ordered: boolean; start: number; items: ListItemBlock[] }
  | { type: 'blockquote'; children: ReleaseNoteBlock[] }
  | { type: 'code'; language?: string; code: string }
  | { type: 'hr' }

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™'
}

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? full
  })
}

const HTML_SIGNATURE_RE =
  /<\/?(?:p|div|h[1-6]|ul|ol|li|pre|blockquote|br|hr|strong|b|em|i|code|a|del|s|strike|span|table|thead|tbody|tr|th|td)\b[^>]*>/i

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'wbr', 'source', 'col'])
const SKIP_TAGS = new Set(['svg', 'style', 'script'])
const BLOCK_CONTAINERS = new Set(['ul', 'ol', 'li', 'p', 'div', 'blockquote', 'pre', 'table', 'thead', 'tbody', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

type HtmlNode =
  | { type: 'text'; text: string }
  | { type: 'element'; tag: string; attrs: Record<string, string>; children: HtmlNode[] }

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const attrRe = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  let match: RegExpExecArray | null
  while ((match = attrRe.exec(raw)) !== null) {
    const key = match[1].toLowerCase()
    const val = match[2] ?? match[3] ?? match[4] ?? ''
    attrs[key] = decodeHtmlEntities(val)
  }
  return attrs
}

function parseHtmlTree(html: string): HtmlNode[] {
  const root: { tag: string; attrs: Record<string, string>; children: HtmlNode[] } = {
    tag: 'root',
    attrs: {},
    children: []
  }
  const stack = [root]
  const tagRe = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
  let cursor = 0
  let skipUntilTag: string | null = null
  let skipDepth = 0

  let match: RegExpExecArray | null
  while ((match = tagRe.exec(html)) !== null) {
    const [full, closingSlash, rawTag, rawAttrs, selfClosing] = match
    if (skipUntilTag) {
      if (rawTag && rawTag.toLowerCase() === skipUntilTag) {
        if (closingSlash) {
          skipDepth--
          if (skipDepth <= 0) skipUntilTag = null
        } else if (!selfClosing) {
          skipDepth++
        }
      }
      cursor = match.index + full.length
      continue
    }

    if (match.index > cursor) {
      stack[stack.length - 1].children.push({
        type: 'text',
        text: decodeHtmlEntities(html.slice(cursor, match.index))
      })
    }
    cursor = match.index + full.length

    // HTML comment
    if (!rawTag) continue

    const tag = rawTag.toLowerCase()
    if (closingSlash) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tag) {
          stack.length = i
          break
        }
      }
      continue
    }

    if (SKIP_TAGS.has(tag)) {
      if (!selfClosing) {
        skipUntilTag = tag
        skipDepth = 1
      }
      continue
    }

    const node = {
      type: 'element' as const,
      tag,
      attrs: parseAttributes(rawAttrs ?? ''),
      children: [] as HtmlNode[]
    }
    stack[stack.length - 1].children.push(node)
    if (!selfClosing && !VOID_TAGS.has(tag)) {
      stack.push(node)
    }
  }

  if (!skipUntilTag && cursor < html.length) {
    stack[stack.length - 1].children.push({
      type: 'text',
      text: decodeHtmlEntities(html.slice(cursor))
    })
  }

  return root.children
}

function isSafeUrl(url: string): boolean {
  return /^(https?:|mailto:)/i.test(url.trim())
}

function wrapInlineMarker(text: string, marker: string): string {
  if (!text.trim()) return text
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)
  if (!match) return text
  return `${match[1]}${marker}${match[2]}${marker}${match[3]}`
}

function wrapInlineCode(text: string): string {
  if (!text) return ''
  let ticks = '`'
  while (text.includes(ticks)) ticks += '`'
  const needsPad = text.startsWith('`') || text.endsWith('`')
  return needsPad ? `${ticks} ${text} ${ticks}` : `${ticks}${text}${ticks}`
}

function extractRawText(nodes: HtmlNode[]): string {
  let out = ''
  for (const node of nodes) {
    if (node.type === 'text') out += node.text
    else if (node.tag === 'br') out += '\n'
    else out += extractRawText(node.children)
  }
  return out
}

function isWhitespaceText(node: HtmlNode): boolean {
  return node.type === 'text' && /^[ \t\r\n]*$/.test(node.text)
}

function isBlockElement(node: HtmlNode): boolean {
  return node.type === 'element' && BLOCK_CONTAINERS.has(node.tag)
}

function renderHtmlNodes(nodes: HtmlNode[]): string {
  let out = ''
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (isWhitespaceText(node)) {
      const prev = nodes[i - 1]
      const next = nodes[i + 1]
      if ((prev && isBlockElement(prev)) || (next && isBlockElement(next))) {
        continue
      }
    }
    out += renderHtmlNode(node)
  }
  return out
}

function renderListItem(node: Extract<HtmlNode, { type: 'element' }>, prefix: string, indent: string): string {
  const parts: string[] = []
  let inlineBuf = ''

  const flushInline = (): void => {
    const trimmed = inlineBuf.trim()
    inlineBuf = ''
    if (trimmed) parts.push(trimmed)
  }

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i]
    if (isWhitespaceText(child)) {
      const prev = node.children[i - 1]
      const next = node.children[i + 1]
      if ((prev && isBlockElement(prev)) || (next && isBlockElement(next))) {
        continue
      }
    }
    if (child.type === 'element' && (child.tag === 'p' || child.tag === 'div' || child.tag === 'ul' || child.tag === 'ol' || child.tag === 'pre' || child.tag === 'blockquote')) {
      flushInline()
      const rendered = renderHtmlNode(child).trim()
      if (rendered) parts.push(rendered)
    } else {
      inlineBuf += renderHtmlNode(child)
    }
  }
  flushInline()

  if (parts.length === 0) return ''
  const combined = parts.join('\n\n')
  const lines = combined.split('\n')
  return `${prefix}${lines[0]}${lines.length > 1 ? `\n${lines.slice(1).map((l) => (l ? `${indent}${l}` : '')).join('\n')}` : ''}`
}

function renderList(node: Extract<HtmlNode, { type: 'element' }>, ordered: boolean): string {
  const items: string[] = []
  let num = ordered ? Number.parseInt(node.attrs['start'] ?? '1', 10) || 1 : 1
  for (const child of node.children) {
    if (child.type !== 'element' || child.tag !== 'li') continue
    const prefix = ordered ? `${num++}. ` : '- '
    const indent = ' '.repeat(prefix.length)
    const item = renderListItem(child, prefix, indent)
    if (item) items.push(item)
  }
  return items.length > 0 ? `\n\n${items.join('\n')}\n\n` : ''
}

function renderHtmlNode(node: HtmlNode): string {
  if (node.type === 'text') {
    return node.text.replace(/[ \t\r\n]+/g, ' ')
  }

  const { tag, attrs, children } = node
  switch (tag) {
    case 'br':
      return '\n'
    case 'hr':
      return '\n\n---\n\n'
    case 'img':
      return attrs['alt']?.trim() ?? ''
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(tag[1])
      const text = renderHtmlNodes(children).replace(/\s+/g, ' ').trim()
      return text ? `\n\n${'#'.repeat(level)} ${text}\n\n` : ''
    }
    case 'p': {
      const text = renderHtmlNodes(children)
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .trim()
      return text ? `\n\n${text}\n\n` : ''
    }
    case 'ul':
      return renderList(node, false)
    case 'ol':
      return renderList(node, true)
    case 'li':
      return renderListItem(node, '- ', '  ')
    case 'blockquote': {
      const inner = renderHtmlNodes(children).replace(/\n{3,}/g, '\n\n').trim()
      if (!inner) return ''
      const quoted = inner
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n')
      return `\n\n${quoted}\n\n`
    }
    case 'pre': {
      const onlyCode = children.length === 1 && children[0].type === 'element' && children[0].tag === 'code' ? children[0] : null
      const codeClass = onlyCode?.attrs['class'] ?? attrs['class'] ?? ''
      const langMatch = /language-([a-zA-Z0-9_-]+)/.exec(codeClass)
      const lang = langMatch ? langMatch[1] : ''
      const raw = extractRawText(onlyCode ? onlyCode.children : children).replace(/^\n+|\n+$/g, '')
      if (!raw) return ''
      let fence = '```'
      while (raw.includes(fence)) fence += '`'
      return `\n\n${fence}${lang}\n${raw}\n${fence}\n\n`
    }
    case 'code':
    case 'kbd':
      return wrapInlineCode(extractRawText(children).replace(/[ \t\r\n]+/g, ' ').trim())
    case 'strong':
    case 'b':
      return wrapInlineMarker(renderHtmlNodes(children), '**')
    case 'em':
    case 'i':
      return wrapInlineMarker(renderHtmlNodes(children), '*')
    case 'del':
    case 's':
    case 'strike':
      return wrapInlineMarker(renderHtmlNodes(children), '~~')
    case 'a': {
      const inner = renderHtmlNodes(children).trim()
      if (!inner) return ''
      const href = attrs['href']?.trim() ?? ''
      if (!href || !isSafeUrl(href)) return inner
      return inner === href ? href : `[${inner}](${href})`
    }
    case 'tr': {
      const cells = children
        .filter((c): c is Extract<HtmlNode, { type: 'element' }> => c.type === 'element' && (c.tag === 'td' || c.tag === 'th'))
        .map((c) => renderHtmlNodes(c.children).replace(/\s+/g, ' ').trim())
      return cells.length > 0 ? `${cells.join(' — ')}\n` : ''
    }
    case 'table': {
      const inner = renderHtmlNodes(children).trim()
      return inner ? `\n\n${inner}\n\n` : ''
    }
    case 'div':
    case 'section':
    case 'article':
    case 'details':
    case 'summary': {
      const inner = renderHtmlNodes(children).trim()
      return inner ? `\n\n${inner}\n\n` : ''
    }
    default:
      return renderHtmlNodes(children)
  }
}

/** Converts GitHub HTML release notes into clean Markdown; leaves Markdown or plain text intact. */
export function htmlToMarkdown(input: string): string {
  const normalized = input.replace(/\r\n?/g, '\n')
  if (!HTML_SIGNATURE_RE.test(normalized)) {
    return normalized.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  }
  const tree = parseHtmlTree(normalized)
  return renderHtmlNodes(tree)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Normalizes `UpdateInfo.releaseNotes` (HTML string, Markdown string, or per-version array) into clean Markdown
 * capped at `maxLength`.
 */
export function normalizeReleaseNotes(
  raw: string | ReleaseNoteEntry[] | null | undefined,
  maxLength = 8000
): string | undefined {
  if (!raw) return undefined
  let combined: string
  if (Array.isArray(raw)) {
    const entries = raw
      .map((entry) => ({
        version: entry.version?.trim(),
        note: htmlToMarkdown(entry.note ?? '')
      }))
      .filter((entry) => entry.note.length > 0)
    if (entries.length === 0) return undefined
    if (entries.length === 1) {
      combined = entries[0].note
    } else {
      combined = entries
        .map((entry) => {
          if (!entry.version) return entry.note
          const firstLine = entry.note.split('\n', 1)[0] ?? ''
          const mentionsVersion = firstLine.includes(entry.version)
          return mentionsVersion ? entry.note : `## v${entry.version}\n\n${entry.note}`
        })
        .join('\n\n')
    }
  } else {
    combined = htmlToMarkdown(raw)
  }

  if (!combined) return undefined
  if (combined.length <= maxLength) return combined

  const slice = combined.slice(0, maxLength)
  const breakAt = slice.lastIndexOf('\n')
  const trimmed = (breakAt > maxLength * 0.5 ? slice.slice(0, breakAt) : slice).trimEnd()
  return `${trimmed}\n\n…`
}

// --- Markdown parser (block + inline) ----------------------------------------

const ESCAPABLE_RE = /^[\\`*_{}[\]()#+\-.!~]/
const WORD_CHAR_RE = /^[a-zA-Z0-9]$/

function findClosingBackticks(text: string, from: number, count: number): number {
  let i = from
  while (i < text.length) {
    if (text[i] === '`') {
      let run = 0
      while (i + run < text.length && text[i + run] === '`') run++
      if (run === count) return i
      i += run
    } else {
      i++
    }
  }
  return -1
}

function findClosingDelimiter(text: string, from: number, delim: string, checkWordBoundary: boolean): number {
  let i = from
  while (i <= text.length - delim.length) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2
      continue
    }
    if (text[i] === '`') {
      let run = 0
      while (i + run < text.length && text[i + run] === '`') run++
      const close = findClosingBackticks(text, i + run, run)
      if (close !== -1) {
        i = close + run
        continue
      }
    }
    if (text.startsWith(delim, i)) {
      const prev = i > 0 ? text[i - 1] : ''
      const next = i + delim.length < text.length ? text[i + delim.length] : ''
      const prevNotSpace = !/^\s$/.test(prev)
      const boundaryOk = !checkWordBoundary || !WORD_CHAR_RE.test(next)
      if (prevNotSpace && boundaryOk) return i
    }
    i++
  }
  return -1
}

function parseLinkAt(text: string, start: number): { label: string; href: string; end: number } | null {
  let depth = 1
  let i = start + 1
  while (i < text.length && depth > 0) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2
      continue
    }
    if (text[i] === '`') {
      let run = 0
      while (i + run < text.length && text[i + run] === '`') run++
      const close = findClosingBackticks(text, i + run, run)
      if (close !== -1) {
        i = close + run
        continue
      }
    }
    if (text[i] === '[') depth++
    else if (text[i] === ']') depth--
    i++
  }
  if (depth !== 0 || text[i] !== '(') return null

  const label = text.slice(start + 1, i - 1)
  let j = i + 1
  let parenDepth = 1
  while (j < text.length && parenDepth > 0) {
    if (text[j] === '\\' && j + 1 < text.length) {
      j += 2
      continue
    }
    if (text[j] === '(') parenDepth++
    else if (text[j] === ')') parenDepth--
    j++
  }
  if (parenDepth !== 0) return null

  const rawHref = text.slice(i + 1, j - 1).trim()
  const href = rawHref.startsWith('<') && rawHref.endsWith('>') ? rawHref.slice(1, -1).trim() : rawHref.split(/\s+/)[0] ?? ''
  if (!isSafeUrl(href)) return null
  return { label, href, end: j }
}

function appendText(nodes: InlineNode[], value: string): void {
  if (!value) return
  const last = nodes[nodes.length - 1]
  if (last && last.type === 'text') last.text += value
  else nodes.push({ type: 'text', text: value })
}

export function parseInlineMarkdown(text: string): InlineNode[] {
  const nodes: InlineNode[] = []
  let i = 0

  while (i < text.length) {
    const ch = text[i]

    if (ch === '\n') {
      const last = nodes[nodes.length - 1]
      if (last && last.type === 'text') {
        last.text = last.text.replace(/ {2,}$/, '')
        if (!last.text) nodes.pop()
      }
      nodes.push({ type: 'break' })
      i++
      continue
    }

    if (ch === '\\' && i + 1 < text.length && ESCAPABLE_RE.test(text[i + 1])) {
      appendText(nodes, text[i + 1])
      i += 2
      continue
    }

    if (ch === '`') {
      let run = 0
      while (i + run < text.length && text[i + run] === '`') run++
      const close = findClosingBackticks(text, i + run, run)
      if (close !== -1) {
        let content = text.slice(i + run, close)
        if (content.length >= 2 && content.startsWith(' ') && content.endsWith(' ') && content.trim().length > 0) {
          content = content.slice(1, -1)
        }
        nodes.push({ type: 'code', text: content })
        i = close + run
        continue
      }
    }

    if (ch === '[') {
      const parsed = parseLinkAt(text, i)
      if (parsed) {
        nodes.push({ type: 'link', href: parsed.href, children: parseInlineMarkdown(parsed.label) })
        i = parsed.end
        continue
      }
    }

    if (ch === '~' && text.startsWith('~~', i) && i + 2 < text.length && !/^\s$/.test(text[i + 2])) {
      const close = findClosingDelimiter(text, i + 2, '~~', false)
      if (close > i + 2) {
        nodes.push({ type: 'del', children: parseInlineMarkdown(text.slice(i + 2, close)) })
        i = close + 2
        continue
      }
    }

    if (ch === '*' || ch === '_') {
      const isUnderscore = ch === '_'
      const prev = i > 0 ? text[i - 1] : ''
      if (!isUnderscore || !WORD_CHAR_RE.test(prev)) {
        let run = 0
        while (i + run < text.length && text[i + run] === ch && run < 3) run++
        const tryLengths = run === 3 ? [3, 2, 1] : run === 2 ? [2, 1] : [1]
        let matched = false
        for (const len of tryLengths) {
          const delim = ch.repeat(len)
          if (i + len >= text.length || /^\s$/.test(text[i + len])) continue
          const close = findClosingDelimiter(text, i + len, delim, isUnderscore)
          if (close > i + len) {
            const inner = parseInlineMarkdown(text.slice(i + len, close))
            if (len === 3) {
              nodes.push({ type: 'strong', children: [{ type: 'em', children: inner }] })
            } else if (len === 2) {
              nodes.push({ type: 'strong', children: inner })
            } else {
              nodes.push({ type: 'em', children: inner })
            }
            i = close + len
            matched = true
            break
          }
        }
        if (matched) continue
      }
    }

    if (ch === 'h' && (text.startsWith('https://', i) || text.startsWith('http://', i))) {
      const prev = i > 0 ? text[i - 1] : ''
      if (prev === '' || /^[\s(\[]$/.test(prev)) {
        const urlMatch = /^https?:\/\/[^\s<>]+/.exec(text.slice(i))
        if (urlMatch) {
          let url = urlMatch[0]
          while (/[.,;:!?)]$/.test(url)) {
            if (url.endsWith(')')) {
              const opens = (url.match(/\(/g) ?? []).length
              const closes = (url.match(/\)/g) ?? []).length
              if (closes <= opens) break
            }
            url = url.slice(0, -1)
          }
          nodes.push({ type: 'link', href: url, children: [{ type: 'text', text: url }] })
          i += url.length
          continue
        }
      }
    }

    appendText(nodes, ch)
    i++
  }

  return nodes
}

const HEADING_RE = /^ {0,3}(#{1,6})(?:\s+(.*))?$/
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const HR_RE = /^ {0,3}(?:(\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/
const BLOCKQUOTE_RE = /^ {0,3}>\s?(.*)$/
const UL_RE = /^( *)([-*+•])\s+(.*)$/
const OL_RE = /^( *)(\d{1,9})([.)])\s+(.*)$/

function matchListLine(line: string): { indent: number; ordered: boolean; start: number; markerWidth: number; content: string } | null {
  const ul = UL_RE.exec(line)
  if (ul) {
    return { indent: ul[1].length, ordered: false, start: 1, markerWidth: ul[2].length + 1, content: ul[3] }
  }
  const ol = OL_RE.exec(line)
  if (ol) {
    return {
      indent: ol[1].length,
      ordered: true,
      start: Number.parseInt(ol[2], 10) || 1,
      markerWidth: ol[2].length + 2,
      content: ol[4]
    }
  }
  return null
}

function startsBlockBoundary(line: string): boolean {
  return HEADING_RE.test(line) || FENCE_RE.test(line) || HR_RE.test(line) || BLOCKQUOTE_RE.test(line) || matchListLine(line) !== null
}

function parseBlocks(lines: string[]): ReleaseNoteBlock[] {
  const blocks: ReleaseNoteBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (/^\s*$/.test(line)) {
      i++
      continue
    }

    const fence = FENCE_RE.exec(line)
    if (fence) {
      const markerChar = fence[1][0]
      const markerLen = fence[1].length
      const language = fence[2].trim() || undefined
      const codeLines: string[] = []
      i++
      while (i < lines.length) {
        const closeMatch = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[i])
        if (closeMatch && closeMatch[1][0] === markerChar && closeMatch[1].length >= markerLen) {
          i++
          break
        }
        codeLines.push(lines[i])
        i++
      }
      blocks.push({ type: 'code', language, code: codeLines.join('\n') })
      continue
    }

    const heading = HEADING_RE.exec(line)
    if (heading) {
      const level = heading[1].length
      const rawText = (heading[2] ?? '').replace(/\s+#+\s*$/, '').trim()
      blocks.push({ type: 'heading', level, children: parseInlineMarkdown(rawText) })
      i++
      continue
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length) {
        const q = BLOCKQUOTE_RE.exec(lines[i])
        if (!q) break
        quoteLines.push(q[1])
        i++
      }
      blocks.push({ type: 'blockquote', children: parseBlocks(quoteLines) })
      continue
    }

    const listStart = matchListLine(line)
    if (listStart) {
      const baseIndent = listStart.indent
      const ordered = listStart.ordered
      const start = listStart.start
      const items: ListItemBlock[] = []

      while (i < lines.length) {
        const current = matchListLine(lines[i])
        if (!current || current.indent !== baseIndent || current.ordered !== ordered) break

        const itemIndent = baseIndent + current.markerWidth
        const itemLines = [current.content]
        i++

        while (i < lines.length) {
          const next = lines[i]
          if (/^\s*$/.test(next)) {
            let look = i + 1
            while (look < lines.length && /^\s*$/.test(lines[look])) look++
            if (look >= lines.length) {
              i = look
              break
            }
            const afterBlank = lines[look]
            const afterIndent = (/^ */.exec(afterBlank)?.[0].length) ?? 0
            if (afterIndent >= itemIndent) {
              itemLines.push('')
              i++
              continue
            }
            break
          }

          const nextIndent = (/^ */.exec(next)?.[0].length) ?? 0
          const nextList = matchListLine(next)
          if (nextList && nextList.indent <= baseIndent) break
          if (nextIndent <= baseIndent + 1 && startsBlockBoundary(next)) break

          itemLines.push(next.slice(Math.min(nextIndent, itemIndent)))
          i++
        }

        items.push({ children: parseBlocks(itemLines) })
      }

      blocks.push({ type: 'list', ordered, start, items })
      continue
    }

    const paraLines: string[] = []
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !startsBlockBoundary(lines[i])) {
      paraLines.push(lines[i])
      i++
    }
    blocks.push({ type: 'paragraph', children: parseInlineMarkdown(paraLines.join('\n')) })
  }

  return blocks
}

/** Parses Markdown (or HTML converted via `htmlToMarkdown`) into structured blocks for rendering. */
export function parseReleaseNotes(input: string): ReleaseNoteBlock[] {
  const markdown = htmlToMarkdown(input)
  if (!markdown) return []
  return parseBlocks(markdown.split('\n'))
}
