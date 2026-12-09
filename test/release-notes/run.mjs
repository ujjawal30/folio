// Tests for release notes normalization (HTML -> Markdown) and Markdown parsing.
// Run with `node test/release-notes/run.mjs`.
import assert from 'node:assert/strict'
import { htmlToMarkdown, normalizeReleaseNotes, parseInlineMarkdown, parseReleaseNotes } from '../../src/shared/releaseNotes.ts'

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
    console.log(`PASS  ${name}`)
  } catch (err) {
    failed++
    console.log(`FAIL  ${name}\n      ${err instanceof Error ? err.stack ?? err.message : String(err)}`)
  }
}

test('GitHub Atom HTML converts to structured Markdown and parses cleanly', () => {
  const atomHtml = `
<p>v1.1.0 enhances Folio’s editing experience, file-opening feedback, font accuracy, and auto-update reliability, alongside UI polish and targeted bug fixes.</p>
<div class="markdown-heading"><h3 class="heading-element">✨ Features</h3><a id="user-content--features" class="anchor" aria-label="Permalink: ✨ Features" href="#-features"><svg class="octicon octicon-link" viewBox="0 0 16 16" width="16" height="16"><path d="M1 1"></path></svg></a></div>
<ul>
<li>
<p><strong>Enhanced Edit Panel:</strong> Added numeric Position and size controls (<code>Left</code>, <code>Top</code>, <code>Width</code>, <code>Height</code>).</p>
</li>
<li>
<p><strong>PostScript Font Matching:</strong> Added <em>PostScript</em> name matching for installed Windows TrueType fonts.</p>
</li>
</ul>
`
  const md = normalizeReleaseNotes(atomHtml)
  assert.ok(md, 'expected normalized markdown')
  assert.ok(md.includes('### ✨ Features'), `expected heading in:\n${md}`)
  assert.ok(md.includes('- **Enhanced Edit Panel:** Added numeric Position and size controls (`Left`, `Top`, `Width`, `Height`).'), md)
  assert.ok(!md.includes('octicon'), 'svg anchor should be omitted')

  const blocks = parseReleaseNotes(md)
  assert.equal(blocks.length, 3)
  assert.equal(blocks[0].type, 'paragraph')
  assert.equal(blocks[1].type, 'heading')
  assert.equal(blocks[1].level, 3)
  assert.equal(blocks[2].type, 'list')
  assert.equal(blocks[2].ordered, false)
  assert.equal(blocks[2].items.length, 2)
  const firstItem = blocks[2].items[0].children[0]
  assert.equal(firstItem.type, 'paragraph')
  assert.equal(firstItem.children[0].type, 'strong')
  assert.ok(firstItem.children.some((n) => n.type === 'code' && n.text === 'Left'))
})

test('GitHub auto-generated release notes HTML with PR links and Full Changelog', () => {
  const html = `
<h2>What's Changed</h2>
<ul>
  <li>feat: add font picker by @ujjawal30 in <a href="https://github.com/ujjawal30/folio/pull/3">https://github.com/ujjawal30/folio/pull/3</a></li>
  <li>fix: crash on <code>auto_update_check</code> by <a href="https://github.com/ujjawal30">@ujjawal30</a></li>
</ul>
<p><strong>Full Changelog</strong>: <a href="https://github.com/ujjawal30/folio/compare/v1.0.0...v1.1.0">https://github.com/ujjawal30/folio/compare/v1.0.0...v1.1.0</a></p>
`
  const blocks = parseReleaseNotes(normalizeReleaseNotes(html) ?? '')
  assert.equal(blocks[0].type, 'heading')
  assert.equal(blocks[0].level, 2)
  assert.equal(blocks[1].type, 'list')
  assert.equal(blocks[1].items.length, 2)
  assert.equal(blocks[2].type, 'paragraph')
  const linkNode = blocks[2].children.find((n) => n.type === 'link')
  assert.ok(linkNode && linkNode.href === 'https://github.com/ujjawal30/folio/compare/v1.0.0...v1.1.0')
})

test('Raw Markdown release notes are preserved and parsed without HTML corruption', () => {
  const rawMd = `v1.1.0 summary with a < b comparison and snake_case_identifier.

## ✨ Features
- **Enhanced Edit Panel:** Supports \`Left\`, \`Top\`, and [docs](https://example.com/docs_(v2)).
  - Nested bullet with *italic* and ~~old~~ text.
1. First ordered step
2. Second ordered step

> Note: Restart applies the update.

\`\`\`ts
const x = 1 < 2
\`\`\`

---
`
  const normalized = normalizeReleaseNotes(rawMd)
  assert.ok(normalized?.includes('a < b comparison'))
  assert.ok(normalized?.includes('snake_case_identifier'))

  const blocks = parseReleaseNotes(normalized ?? '')
  assert.equal(blocks[0].type, 'paragraph')
  // snake_case_identifier must not be split into italic!
  assert.equal(blocks[0].children.length, 1)
  assert.equal(blocks[0].children[0].type, 'text')
  assert.ok(blocks[0].children[0].text.includes('snake_case_identifier'))

  assert.equal(blocks[1].type, 'heading')
  assert.equal(blocks[2].type, 'list')
  assert.equal(blocks[2].ordered, false)
  // Nested list inside first item
  assert.equal(blocks[2].items[0].children.length, 2)
  assert.equal(blocks[2].items[0].children[1].type, 'list')

  assert.equal(blocks[3].type, 'list')
  assert.equal(blocks[3].ordered, true)
  assert.equal(blocks[3].items.length, 2)

  assert.equal(blocks[4].type, 'blockquote')
  assert.equal(blocks[5].type, 'code')
  assert.equal(blocks[5].language, 'ts')
  assert.equal(blocks[5].code, 'const x = 1 < 2')
  assert.equal(blocks[6].type, 'hr')
})

test('Inline link with balanced parentheses and unsafe URL rejection', () => {
  const nodes = parseInlineMarkdown('[PDF](https://en.wikipedia.org/wiki/PDF_(file_format)) and [bad](javascript:alert(1))')
  const links = nodes.filter((n) => n.type === 'link')
  assert.equal(links.length, 1)
  assert.equal(links[0].href, 'https://en.wikipedia.org/wiki/PDF_(file_format)')
})

test('Trailing space inside HTML <strong> moves outside ** markers', () => {
  const md = htmlToMarkdown('<p><strong>Bold label: </strong>next words</p>')
  assert.equal(md, '**Bold label:** next words')
  const nodes = parseInlineMarkdown(md)
  assert.equal(nodes[0].type, 'strong')
})

test('Multi-version ReleaseNoteInfo array adds version headings when needed', () => {
  const md = normalizeReleaseNotes([
    { version: '1.1.0', note: '<p>Latest changes</p><ul><li>Fix A</li></ul>' },
    { version: '1.0.1', note: '<p>Patch fix</p>' }
  ])
  assert.ok(md?.startsWith('## v1.1.0'))
  assert.ok(md?.includes('## v1.0.1'))
  assert.ok(md?.includes('- Fix A'))
})

test('Legacy bullet plain text still parses as list', () => {
  const blocks = parseReleaseNotes('Summary line\n• First item\n• Second item')
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0].type, 'paragraph')
  assert.equal(blocks[1].type, 'list')
  assert.equal(blocks[1].items.length, 2)
})

test('HTML entity decoding avoids double-unescaping', () => {
  const md = htmlToMarkdown('<p>&amp;lt;tag&amp;gt; &amp; &rsquo;quote&rsquo;</p>')
  assert.equal(md, '&lt;tag&gt; & ’quote’')
})

test('Truncation respects line boundaries', () => {
  const longText = Array.from({ length: 50 }, (_, i) => `- Item ${i + 1}: description text here`).join('\n')
  const out = normalizeReleaseNotes(longText, 120)
  assert.ok(out && out.endsWith('\n\n…'))
  assert.ok(out.length <= 125)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
