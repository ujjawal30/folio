// Editing text in a PDF made by a browser (Chromium's Print to PDF, which draws everything at 0.75 of the style sheet's sizes):
// the sizes read are the ones on the page, the first click after start-up already has the file's font, and entering the editor
// does not change where lines break.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectRoot } from '../lib/app.mjs'

export default {
  name: 'Text editing keeps what the page shows (browser-made PDF)',
  async run({ app, check, work, openDoc }) {
    const pdf = join(work, 'chromium.pdf')
    execFileSync(join(projectRoot, 'node_modules/electron/dist/electron.exe'), [fileURLToPath(new URL('../lib/chromiumPdf.cjs', import.meta.url)), pdf], { timeout: 60000 })
    const tab = await openDoc(pdf)
    const blocks = await app.run(async (a) => {
      const id = window.__studio.workspace.getState().documents[a.tab].engineId
      const found = await window.__studio.engine.getTextBlocks(id, 0)
      return found.map((b) => ({ size: b.size, lines: b.lines.length, width: b.width, font: b.fontName }))
    }, { tab })
    check('the sizes read are the ones drawn (27 pt title, 10.5 pt text), not the style sheet\'s', Math.abs(blocks[0].size - 27) < 0.2 && Math.abs(blocks[1].size - 10.5) < 0.2, JSON.stringify(blocks))

    // The first click right after the fonts are forgotten (as at start-up, before they are listed).
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { workbench: 'edit' }), { tab })
    await app.run((a) => window.__studio.actions.enterMode(a.tab, 'edit', 'edit-text'), { tab })
    await app.run(() => window.__studio.textFonts.useFonts.setState({ system: new Map(), state: 'idle' }))
    await app.waitFor(() => document.querySelectorAll('[data-text-block]').length >= 2)
    const rects = await app.run(() =>
      [...document.querySelectorAll('[data-text-block]')].map((e) => {
        const r = e.getBoundingClientRect()
        return { x: r.left, y: r.top, w: r.width, h: r.height }
      })
    )
    const pick = async (i) => {
      await app.click(rects[i].x + 20, rects[i].y + rects[i].h / 2)
      await app.waitFor(() => !!document.querySelector('[data-text-editor] .ProseMirror, [data-text-editor]'))
      await app.sleep(700)
      const result = await app.run(() => {
        const e = document.querySelector('[data-text-editor]')
        const pm = e.querySelector('.ProseMirror') || e
        const tops = new Set()
        const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const range = document.createRange()
          range.selectNodeContents(n)
          for (const r of range.getClientRects()) tops.add(Math.round(r.top / 4))
        }
        const widest = Math.max(...[...pm.querySelectorAll('span')].map((x) => x.getBoundingClientRect().width), 0)
        return { font: getComputedStyle(pm.querySelector('span') || pm).fontFamily, lines: tops.size, width: pm.getBoundingClientRect().width, widest, notice: !!document.querySelector('[data-font-substitute]') }
      })
      // Esc inside the editor (where a person types it) leaves the box; the page's own Esc handling ignores keys typed in a box.
      await app.run(() => (document.querySelector('[data-text-editor] .ProseMirror') ?? document).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      await app.sleep(300)
      return result
    }
    const title = await pick(0)
    check('the first click already has the file\'s own font (Segoe UI), not Helvetica', /folio-font-/.test(title.font), JSON.stringify(title))
    check('the title is drawn about as wide as on the page and stays on one line', title.lines === 1 && Math.abs(title.width - rects[0].w) / rects[0].w < 0.06, JSON.stringify({ title, page: rects[0] }))
    const body = await pick(1)
    check('the paragraph keeps its two lines on entering the editor', body.lines === blocks[1].lines, JSON.stringify({ body, expected: blocks[1].lines }))
    const roboto = await pick(2)
    check('a font that is not Segoe UI is matched too (an installed Roboto, else a stand-in with a notice)', /folio-font-/.test(roboto.font) || roboto.notice, JSON.stringify(roboto))
  }
}
