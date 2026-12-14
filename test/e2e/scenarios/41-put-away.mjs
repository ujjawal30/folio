// One rule for putting things away: whatever a toolbar button turned on (a tool, or a page of a panel) goes off again by choosing the
// same button, by Esc, by V (Select) and by closing the panel, and then nothing is lit and no panel is left open.
// Fix 1 of the mode audit covers the panel pages below, fix 2 the tools of Edit, Measure and Fill & sign (each with the panel title it has); later fixes add more.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

// [mode, entry, V leaves it on?]  Prepare a form: Select is a tool inside the mode, so V keeps the mode and its panel.
// [mode, entry, V leaves it on?, panel title]
const PANEL_PAGES = [
  ['edit', 'command:edit.text', false, 'Select text and objects'], ['edit', 'command:edit.addText', false, 'Add text'],
  ['annotate', 'command:measure.distance', false, 'Measure distance'], ['annotate', 'command:measure.perimeter', false, 'Measure perimeter'], ['annotate', 'command:measure.area', false, 'Measure area'],
  ['forms', 'tool:fs-text', false, 'Type text'], ['forms', 'tool:fs-check', false, 'Check mark'], ['forms', 'tool:fs-cross', false, 'Cross mark'], ['forms', 'tool:fs-dot', false, 'Dot'],
  ['forms', 'tool:fs-rect', false, 'Rectangle'], ['forms', 'tool:fs-line', false, 'Line'], ['forms', 'tool:fs-date', false, 'Date'], ['forms', 'tool:fs-signature', false, 'Sign'], ['forms', 'tool:fs-initials', false, 'Initials'],
  ['edit', 'form:header-footer'], ['edit', 'form:watermark'], ['edit', 'form:background'], ['edit', 'form:bates'], ['edit', 'form:link'], ['edit', 'form:button'], ['edit', 'form:attach'],
  ['protect', 'command:protect.password'], ['protect', 'command:protect.sanitize'],
  ['pages', 'command:pages.organize'],
  ['convert', 'command:export.word', false, 'Convert to Word'], ['convert', 'command:export.powerpoint', false, 'Convert to PowerPoint'], ['convert', 'command:export.excel', false, 'Convert to Excel'],
  ['convert', 'command:export.images', false, 'Convert to images'], ['convert', 'command:export.text', false, 'Convert to text'], ['convert', 'command:save.reduced'],
  ['annotate', 'tool:stamp'],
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
      await app.waitFor((k) => !!document.querySelector(`[data-frame="workbench"] button[data-entry="${k}"]:not([disabled])`), key).catch((e) => { throw new Error(`no button ${key}: ${e.message.slice(0, 30)}`) })
      await app.run((k) => document.querySelector(`[data-frame="workbench"] button[data-entry="${k}"]`).click(), key)
      await app.sleep(500)
    }
    // The Fill tools after Type text sit in a menu (a split button); they are armed through the store, and the button that shows then is the main one.
    const IN_MENU = { 'tool:stamp': 'comment' }
    for (const t of ['fs-check', 'fs-cross', 'fs-dot', 'fs-rect', 'fs-line', 'fs-date']) IN_MENU[`tool:${t}`] = 'fillsign'
    const MODE_OF = (k) => (k.startsWith('tool:fs-') ? 'fillsign' : k.startsWith('tool:redact') ? 'redact' : 'comment')
    // Tools are armed through the store here (a split button shows only one of its tools, and which one depends on what was used last).
    const armTool = async (k) => {
      await app.run((a) => window.__studio.actions.enterMode(a.tab, a.mode, a.tool), { tab, mode: MODE_OF(k), tool: k.slice(5) })
      await app.sleep(500)
    }
    const arm = async (k) => {
      if (!IN_MENU[k]) return press(k)
      await app.run((a) => window.__studio.actions.enterMode(a.tab, a.mode, a.tool), { tab, mode: IN_MENU[k], tool: k.slice(5) })
      await app.sleep(500)
    }
    const key = (k) => app.run((x) => document.dispatchEvent(new KeyboardEvent('keydown', { key: x, bubbles: true })), k)
    const quiet = (s) => s.lit.length === 0 && s.tool === 'select' && s.mode === 'view' && s.left === null && !s.organize && !s.dock
    const bad = { again: [], v: [], esc: [], close: [], on: [], title: [] }

    for (const [mode, entry, vKeeps, title] of PANEL_PAGES) {
      await reset(mode)
      await arm(entry)
      const on = await snap()
      if (title) {
        const got = await app.run(() => document.querySelector('[data-frame="inspector"] h2')?.textContent.trim())
        if (got !== title) bad.title.push(`${entry}: "${got}" (wanted "${title}")`)
      }
      if (!(on.lit.length === 1 && on.lit[0] === entry && on.dock)) bad.on.push(`${entry}: ${JSON.stringify(on.lit)} dock=${on.dock}`)
      await press(entry)
      const again = await snap()
      if (!quiet(again)) bad.again.push(`${entry}: ${JSON.stringify(again)}`)

      await reset(mode); await arm(entry)
      await key('v'); await app.sleep(400)
      const v = await snap()
      if (vKeeps ? !(v.dock && v.left) : !quiet(v)) bad.v.push(`${entry}: ${JSON.stringify(v)}`)

      await reset(mode); await arm(entry)
      await key('Escape'); await app.sleep(400)
      const esc = await snap()
      if (!quiet(esc)) bad.esc.push(`${entry}: ${JSON.stringify(esc)}`)

      await reset(mode); await arm(entry)
      await app.run(() => document.querySelector('[data-frame="inspector"] button[aria-label="Close panel"], [data-frame="inspector"] button[aria-label^="Close "]')?.click())
      await app.sleep(400)
      const close = await snap()
      if (!quiet(close)) bad.close.push(`${entry}: ${JSON.stringify(close)}`)
    }
    check('each tool names its own panel (Select text and objects, Add text, Measure distance, Type text, Sign, ...)', bad.title.length === 0, bad.title.join('\n'))
    check('each panel page lights only its own button and opens its panel', bad.on.length === 0, bad.on.join('\n'))
    check('choosing the same button again puts the page away', bad.again.length === 0, bad.again.join('\n'))
    check('V puts the page away (in Prepare a form Select is a tool inside the mode, so the panel stays)', bad.v.length === 0, bad.v.join('\n'))
    check('Esc puts the page away, Prepare a form included', bad.esc.length === 0, bad.esc.join('\n'))
    check('closing the panel puts the page away', bad.close.length === 0, bad.close.join('\n'))
    // Fix 3: a tool and a panel page are never on together. From each one to each other one of the same toolbar, only the last is lit.
    const GROUPS = [
      ['edit', ['command:edit.text', 'command:edit.addText', 'form:header-footer', 'form:watermark']],
      ['forms', ['tool:fs-text', 'tool:fs-signature', 'tool:fs-date', 'command:tool.prepare-form']],
      ['annotate', ['tool:note', 'command:measure.distance', 'tool:stamp', 'tool:highlight']],
      ['protect', ['tool:redact-text', 'command:redact.find', 'command:protect.password', 'command:protect.sanitize']],
      ['convert', ['command:export.word', 'command:export.images', 'command:save.reduced']]
    ]
    const many = []
    for (const [mode, entries] of GROUPS) {
      for (const a of entries) {
        for (const b of entries) {
          if (a === b) continue
          await reset(mode)
          await (a.startsWith('tool:') ? armTool(a) : arm(a))
          await (b.startsWith('tool:') ? armTool(b) : arm(b))
          const s = await snap()
          if (!(s.lit.length === 1 && s.lit[0] === b)) many.push(`${a} then ${b}: lit ${JSON.stringify(s.lit)} (mode ${s.mode}, tool ${s.tool}, panel ${s.left})`)
        }
      }
    }
    check('choosing one tool or page after another leaves only the last one lit', many.length === 0, many.join('\n'))

    // Convert: choosing another format inside the panel moves the lit button and the title with it
    await reset('convert'); await press('command:export.word')
    await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] [role="radio"], [data-frame="inspector"] label')].find((el) => /Microsoft Excel/.test(el.textContent))?.click())
    await app.sleep(400)
    const picked = await snap()
    const pickedTitle = await app.run(() => document.querySelector('[data-frame="inspector"] h2')?.textContent.trim())
    check('choosing a format in the Convert panel lights that format and names the panel for it', picked.lit.length === 1 && picked.lit[0] === 'command:export.excel' && pickedTitle === 'Convert to Excel', JSON.stringify({ lit: picked.lit, pickedTitle }))

    // Esc in Edit: what is selected goes first, then the tool (and with it the mode and the panel)
    await reset('edit')
    await app.run((id) => {
      window.__studio.actions.enterMode(id, 'edit', 'edit-text')
      const doc = window.__studio.workspace.getState().documents[id]
      window.__studio.objectedit.useObjectEdit.setState({ selection: { tabId: id, page: 0, engineId: doc.engineId, objects: [], blocks: [] } })
    }, tab)
    await app.sleep(400)
    await key('Escape'); await app.sleep(300)
    const first = await snap()
    check('the first Esc in Edit clears the selection and keeps the tool', first.mode === 'edit' && first.tool === 'edit-text' && !(await app.run(() => !!window.__studio.objectedit.useObjectEdit.getState().selection)), JSON.stringify(first))
    await key('Escape'); await app.sleep(300)
    check('the second Esc ends Edit and closes its panel', quiet(await snap()))
    await reset('read')
    await app.clearViewport()
  }
}
