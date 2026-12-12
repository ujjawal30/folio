// The stamping forms' text style reaches the file: a header typed in the Header and footer form, set in Times, bold and underlined,
// is read back from the saved page as Times-Bold with a line under it.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Header text style: font, bold and underline reach the page',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'stamp-style.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const lines = () =>
      app.run(async (a) => {
        const id = window.__studio.workspace.getState().documents[a.tab].engineId
        const objects = await window.__studio.engine.getPageObjects(id, 0)
        return objects.filter((o) => o.kind === 'path' && o.height < 1.5 && o.width > 20).length
      }, { tab })
    const before = await lines()
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: 'edit', openForm: 'header-footer', workbench: 'edit' }), { tab })
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Header, center"]`), dock)
    await app.sleep(400)
    // The text.
    await app.run((s) => {
      const el = document.querySelector(`${s} input[aria-label="Header, center"]`)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Confidential')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, dock)
    // The style: Bold and Underline buttons, and Times from the font list (real clicks).
    for (const name of ['Bold', 'Underline']) await app.run((a) => document.querySelector(`${a.dock} [role="group"][aria-label="Character style"] button[aria-label="${a.name}"]`).click(), { dock, name })
    const box = await app.run((s) => { const r = document.querySelector(`${s} input[aria-label="Font"]`).getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 } }, dock)
    await app.click(box.x, box.y)
    await app.waitFor(() => document.querySelectorAll('[role="option"]').length > 0)
    const times = await app.run(() => { const o = [...document.querySelectorAll('[role="option"]')].find((x) => x.textContent.trim() === 'Times'); const r = o.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
    await app.click(times.x, times.y)
    await app.sleep(300)
    const shown = await app.run((s) => ({ font: document.querySelector(`${s} input[aria-label="Font"]`).value, bold: document.querySelector(`${s} button[aria-label="Bold"]`).getAttribute('aria-pressed'), underline: document.querySelector(`${s} button[aria-label="Underline"]`).getAttribute('aria-pressed') }), dock)
    check('the form shows Times, Bold and Underline chosen', shown.font === 'Times' && shown.bold === 'true' && shown.underline === 'true', JSON.stringify(shown))
    check('and says what Add will do', await app.run((s) => /Adds to all 3 pages/.test(document.querySelector(`${s} [data-apply-note]`)?.textContent ?? ''), dock))
    await shot('p5-header-style')
    await app.run((s) => [...document.querySelectorAll(`${s} [data-task-form] button`)].find((b) => b.textContent.trim() === 'Add header and footer').click(), dock)
    await app.waitFor(async (a) => { const id = window.__studio.workspace.getState().documents[a.tab].engineId; const blocks = await window.__studio.engine.getTextBlocks(id, 0); return blocks.some((b) => /Confidential/.test(b.text)) }, { tab }, { timeout: 20000 })
    const found = await app.run(async (a) => {
      const id = window.__studio.workspace.getState().documents[a.tab].engineId
      const blocks = await window.__studio.engine.getTextBlocks(id, 0)
      const b = blocks.find((x) => /Confidential/.test(x.text))
      return { text: b.text, font: b.fontName, bold: b.bold, italic: b.italic, size: b.size }
    }, { tab })
    check('the header is on the page in Times Bold', /Times/i.test(found.font) && found.bold && !found.italic && Math.abs(found.size - 10) < 0.3, JSON.stringify(found))
    check('and has a line under it', (await lines()) > before, `${before} -> ${await lines()}`)
  }
}
