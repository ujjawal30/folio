// The Edit panel shows an option form (Header and footer, Watermark...) or the controls for what is selected, never both.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Edit panel: form and selection are exclusive',
  async run({ app, check, pdfs, work, openDoc }) {
    const target = join(work, 'edit-exclusive.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const state = () =>
      app.run((s) => {
        const el = document.querySelector(s)
        const titles = el ? [...el.querySelectorAll('h2, h3')].map((h) => h.textContent.trim()) : []
        return { open: !!el, titles, hint: !!el && /Click text or an object/.test(el.textContent), format: !!el?.querySelector('[role="group"][aria-label="Format text"]'), font: !!el?.querySelector('input[aria-label="Font"]') }
      }, dock)
    const press = async (key) => {
      await app.waitFor((k) => !!document.querySelector(`[data-entry="${k}"]:not([disabled])`), key)
      await app.run((k) => document.querySelector(`[data-entry="${k}"]`).click(), key)
      await app.sleep(500)
    }
    const clickFirstBlock = async () => {
      await app.waitFor(() => !!document.querySelector('[data-text-block]'))
      const at = await app.run(() => {
        const r = document.querySelector('[data-text-block]').getBoundingClientRect()
        return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }
      })
      await app.click(at.x, at.y)
      await app.sleep(600)
    }

    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', workbench: 'edit' }), { tab })
    await app.sleep(250)
    await app.run((a) => window.__studio.actions.enterMode(a.tab, 'edit', 'edit-text'), { tab })
    await app.waitFor((s) => !!document.querySelector(s), dock)
    await app.sleep(300)

    // A form first, then a click on text.
    await press('form:header-footer')
    let now = await state()
    check('Header and footer shows its form and no text formatting', now.titles.some((t) => /Header and footer/.test(t)) && !now.format && !now.hint, JSON.stringify(now))
    // A form ends the Edit tool (one thing is on at a time), so the tool is chosen again to click text; that puts the form away.
    await press('command:edit.text')
    await clickFirstBlock()
    now = await state()
    check('clicking a text block then shows Format text only', now.format && now.font && !now.titles.some((t) => /Header and footer|Watermark/.test(t)), JSON.stringify(now))
    check('and the form is closed in the view state', await app.run((a) => window.__studio.workspace.getState().views[a.tab].openForm === null, { tab }))

    // Text selected, then a form.
    await press('form:watermark')
    now = await state()
    check('opening Watermark with text selected shows the Watermark form only', now.titles.some((t) => /Watermark/.test(t)) && !now.format, JSON.stringify(now))
    check('and nothing stays selected or typed in', await app.run(() => !window.__studio.objectedit?.useObjectEdit?.getState().selection && !window.__studio.textedit?.useTextEdit?.getState().session))

    // With a form open and no selection, the "click text" hint must not sit beside it.
    check('the "click text" hint is not shown beside a form', !now.hint, JSON.stringify(now))
    await press('command:edit.text')
    await clickFirstBlock()
    now = await state()
    check('clicking text again returns to Format text', now.format && !now.titles.some((t) => /Watermark/.test(t)), JSON.stringify(now))
  }
}
