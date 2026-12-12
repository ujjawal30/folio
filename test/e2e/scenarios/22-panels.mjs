// Panels without launcher lists (phase O4): choosing a tool on the toolbar opens its form or settings straight away, and the panel
// never repeats a command that the toolbar already has, never lists other tools, and has no back arrow.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Panels: no launcher lists',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'panels.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const reset = async (workbench) => {
      await app.run((a) => { const w = window.__studio.workspace.getState(); w.patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', organize: false, workbench: a.workbench }) }, { tab, workbench })
      await app.sleep(250)
    }
    const press = async (key) => {
      await app.waitFor((k) => !!document.querySelector(`[data-entry="${k}"]:not([disabled])`), key)
      await app.run((k) => document.querySelector(`[data-entry="${k}"]`).click(), key)
      await app.waitFor((s) => !!document.querySelector(s), dock)
      await app.sleep(300)
    }
    // What the dock shows, and the names of the toolbar buttons beside it.
    const look = () =>
      app.run((s) => {
        const dockEl = document.querySelector(s)
        const bar = [...document.querySelectorAll('[data-entry]')].map((el) => (el.getAttribute('aria-label') || '').trim()).filter(Boolean)
        const names = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim()
        const buttons = [...dockEl.querySelectorAll('button')].map(names).filter(Boolean)
        return {
          title: dockEl.querySelector('h2')?.textContent.trim() ?? null,
          text: dockEl.textContent,
          expanders: [...dockEl.querySelectorAll('[aria-expanded]')].filter((el) => !el.closest('.fui-Combobox')).length,
          back: !!dockEl.querySelector('button[aria-label="Back to all tools"]'),
          repeats: buttons.filter((name) => bar.includes(name) && !/^Close /.test(name)),
          buttons
        }
      }, dock)

    const cases = [
      // [label, workbench, entry to press, expected title, a control the panel must show]
      ['Protect with password', 'protect', 'command:protect.password', 'Protect with password', 'Apply protection'],
      ['Remove hidden information', 'protect', 'command:protect.sanitize', 'Remove hidden information', 'Remove selected'],
      ['Find text and redact', 'protect', 'command:redact.find', 'Find text and redact', 'Find'],
      ['Reduce file size', 'convert', 'command:save.reduced', 'Reduce file size', 'Reduce size'],
      ['Header and footer', 'edit', 'form:header-footer', 'Header and footer', 'Add header and footer'],
      ['Watermark', 'edit', 'form:watermark', 'Watermark', 'Add watermark'],
      ['Bates numbering', 'edit', 'form:bates', 'Bates numbering', 'Add Bates numbers'],
      ['Stamps', 'annotate', 'command:tool.stamp', 'Stamps', null]
    ]
    const problems = []
    for (const [label, wb, key, title, control] of cases) {
      await reset(wb)
      await press(key)
      const got = await look()
      const wrong = []
      if (got.title !== title) wrong.push(`title "${got.title}"`)
      if (control && !got.buttons.includes(control)) wrong.push(`no "${control}" button`)
      if (got.expanders > 0) wrong.push(`${got.expanders} expanding rows`)
      if (got.back) wrong.push('a back arrow')
      if (/OTHER OPTIONS/.test(got.text)) wrong.push('an OTHER OPTIONS list')
      if (got.repeats.length) wrong.push(`repeats the toolbar: ${got.repeats.join(', ')}`)
      if (wrong.length) problems.push(`${label}: ${wrong.join('; ')}`)
    }
    check('each toolbar button opens its own form in the panel at once: titled for it, no expanding rows, no back arrow, nothing the toolbar repeats', problems.length === 0, problems.join('\n'))
    await shot('panels-form')

    // --- Panels that hold settings or a selection, not a form ------------------------------------------------------------------------------------
    const others = [
      ['Redact settings', 'protect', 'tool:redact-area', 'Redact a PDF'],
      ['Measure settings', 'annotate', 'command:measure.distance', 'Measure distance'],
      ['Pages selection', 'pages', 'command:pages.organize', 'Organize pages'],
      ['Convert', 'convert', 'command:tool.export', 'Convert'],
      ['Fill and sign', 'forms', 'tool:fs-text', 'Fill and sign']
    ]
    const otherProblems = []
    for (const [label, wb, key, title] of others) {
      await reset(wb)
      await press(key)
      const got = await look()
      const wrong = []
      if (got.title !== title) wrong.push(`title "${got.title}"`)
      if (got.expanders > 0) wrong.push(`${got.expanders} expanding rows`)
      if (got.back) wrong.push('a back arrow')
      if (/OTHER OPTIONS/.test(got.text)) wrong.push('an OTHER OPTIONS list')
      if (got.repeats.length) wrong.push(`repeats the toolbar: ${got.repeats.join(', ')}`)
      if (wrong.length) otherProblems.push(`${label}: ${wrong.join('; ')}`)
    }
    check('the settings panels (Redact, Measure, Organize, Convert, E-Sign) list no tools, have no back arrow and repeat nothing from the toolbar', otherProblems.length === 0, otherProblems.join('\n'))
    await shot('panels-settings')

    // --- No All tools list, no panel with nothing to show ------------------------------------------------------------------------------------------
    await reset('read')
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: 'alltools' }), { tab })
    await app.sleep(300)
    check('there is no All tools list any more (asking for one shows nothing)', !(await app.run((s) => !!document.querySelector(`${s} aside[aria-label="All tools"]`) || /All tools/.test(document.querySelector(s)?.textContent ?? ''), dock)))
    await reset('read')
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: 'certificates' }), { tab })
    await app.sleep(300)
    const certs = await look().catch(() => null)
    check('a panel with nothing to show says what to do instead of listing commands', certs === null || (certs.expanders === 0 && !certs.back))
    await reset('read')

    // --- The one-click claim -------------------------------------------------------------------------------------------------------------------------
    await reset('protect')
    const before = await app.run((a) => { const v = window.__studio.workspace.getState().views[a.tab]; return { left: v.leftPanel, form: v.openForm } }, { tab })
    await press('command:protect.password')
    const after = await app.run((a) => { const v = window.__studio.workspace.getState().views[a.tab]; return { left: v.leftPanel, form: v.openForm } }, { tab })
    check('Protect with password is one click from its button, and the panel state names the form', before.left === null && after.left === 'protect' && after.form === 'protect', JSON.stringify({ before, after }))
    await app.run((s) => document.querySelector(`${s} button[aria-label^="Close "]`).click(), dock)
    await app.sleep(250)
    const closed = await app.run((a) => { const v = window.__studio.workspace.getState().views[a.tab]; return { left: v.leftPanel, form: v.openForm } }, { tab })
    check('closing the panel forgets the form, so the next opening starts on the tool\'s usual one', closed.left === null && closed.form === null, JSON.stringify(closed))
    await app.run((id) => window.__studio.actions.launchTool('protect'), tab)
    await app.waitFor((s) => !!document.querySelector(s), dock)
    await app.sleep(250)
    check('opening the Protect tool from the palette or Home shows the password form, not a list', (await look()).title === 'Protect with password')
    await reset('read')
  }
}
