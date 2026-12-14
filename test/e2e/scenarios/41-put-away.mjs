// One rule for putting things away: whatever a toolbar button turned on (a tool, or a page of a panel) goes off again by choosing the
// same button, by Esc, by V (Select) and by closing the panel, and then nothing is lit and no panel is left open.
// Fix 1 of the mode audit covers the panel pages below; later fixes add the tools of each mode to the tables.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

// [mode, entry, V leaves it on?]  Prepare a form: Select is a tool inside the mode, so V keeps the mode and its panel.
const PANEL_PAGES = [
  ['edit', 'form:header-footer'], ['edit', 'form:watermark'], ['edit', 'form:background'], ['edit', 'form:bates'], ['edit', 'form:link'], ['edit', 'form:button'], ['edit', 'form:attach'],
  ['protect', 'command:protect.password'], ['protect', 'command:protect.sanitize'],
  ['pages', 'command:pages.organize'],
  ['convert', 'command:tool.export'], ['convert', 'command:save.reduced'],
  ['annotate', 'command:tool.stamp'],
  ['forms', 'command:tool.prepare-form', true]
]

export default {
  name: 'Put away: the same button, Esc, V and closing the panel',
  async run({ app, check, pdfs, work, openDoc }) {
    const target = join(work, 'put-away.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    await app.setViewport(1800, 900, 1)
    const reset = async (workbench) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, mode: 'view', tool: 'select', organize: false, panTool: false, areaTool: null, readMode: false, inspectorOpen: false, pinTool: false, workbench: a.workbench }), { tab, workbench })
      await app.sleep(250)
    }
    const snap = () =>
      app.run((id) => {
        const v = window.__studio.workspace.getState().views[id]
        return {
          mode: v.mode, tool: v.tool, left: v.leftPanel, organize: v.organize,
          lit: [...document.querySelectorAll('[data-frame="workbench"] [data-strip] [aria-pressed="true"]')].map((b) => b.getAttribute('data-entry')),
          dock: !!document.querySelector('[data-frame="inspector"]')
        }
      }, tab)
    const press = async (key) => {
      await app.waitFor((k) => !!document.querySelector(`[data-frame="workbench"] button[data-entry="${k}"]:not([disabled])`), key)
      await app.run((k) => document.querySelector(`[data-frame="workbench"] button[data-entry="${k}"]`).click(), key)
      await app.sleep(500)
    }
    const key = (k) => app.run((x) => document.dispatchEvent(new KeyboardEvent('keydown', { key: x, bubbles: true })), k)
    const quiet = (s) => s.lit.length === 0 && s.tool === 'select' && s.mode === 'view' && s.left === null && !s.organize && !s.dock
    const bad = { again: [], v: [], esc: [], close: [], on: [] }

    for (const [mode, entry, vKeeps] of PANEL_PAGES) {
      await reset(mode)
      await press(entry)
      const on = await snap()
      if (!(on.lit.length === 1 && on.lit[0] === entry && on.dock)) bad.on.push(`${entry}: ${JSON.stringify(on.lit)} dock=${on.dock}`)
      await press(entry)
      const again = await snap()
      if (!quiet(again)) bad.again.push(`${entry}: ${JSON.stringify(again)}`)

      await reset(mode); await press(entry)
      await key('v'); await app.sleep(400)
      const v = await snap()
      if (vKeeps ? !(v.dock && v.left) : !quiet(v)) bad.v.push(`${entry}: ${JSON.stringify(v)}`)

      await reset(mode); await press(entry)
      await key('Escape'); await app.sleep(400)
      const esc = await snap()
      if (!quiet(esc)) bad.esc.push(`${entry}: ${JSON.stringify(esc)}`)

      await reset(mode); await press(entry)
      await app.run(() => document.querySelector('[data-frame="inspector"] button[aria-label="Close panel"], [data-frame="inspector"] button[aria-label^="Close "]')?.click())
      await app.sleep(400)
      const close = await snap()
      if (!quiet(close)) bad.close.push(`${entry}: ${JSON.stringify(close)}`)
    }
    check('each panel page lights only its own button and opens its panel', bad.on.length === 0, bad.on.join('\n'))
    check('choosing the same button again puts the page away', bad.again.length === 0, bad.again.join('\n'))
    check('V puts the page away (in Prepare a form Select is a tool inside the mode, so the panel stays)', bad.v.length === 0, bad.v.join('\n'))
    check('Esc puts the page away, Prepare a form included', bad.esc.length === 0, bad.esc.join('\n'))
    check('closing the panel puts the page away', bad.close.length === 0, bad.close.join('\n'))
    await reset('read')
    await app.clearViewport()
  }
}
