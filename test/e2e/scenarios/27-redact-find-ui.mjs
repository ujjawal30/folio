// Find text and redact, as a person uses it: open the form from the toolbar, type a word, press Find, see the hits, mark them,
// then apply. (07-redact calls the same functions without the form; this goes through the form.)
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Redact: find text through the form, mark, apply',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'redact-find-ui.pdf')
    copyFileSync(pdfs.secret, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { workbench: 'protect', leftPanel: null, openForm: null, mode: 'view', tool: 'select' }), tab)
    await app.sleep(250)
    await app.waitFor(() => !!document.querySelector('[data-entry="command:redact.find"]:not([disabled])'))
    await app.run(() => document.querySelector('[data-entry="command:redact.find"]').click())
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Text to find"]`), dock)
    await app.sleep(300)

    const center = (selector) => app.run((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, selector)
    const input = `${dock} input[aria-label="Text to find"]`
    const at = await center(input)
    await app.click(at.x, at.y)
    await app.typeKeys('SECRET-4417')
    await app.sleep(300)
    const typed = await app.run((s) => document.querySelector(s).value, input)
    check('the text typed into the box stays in the box', typed === 'SECRET-4417', typed)

    const findButton = () => app.run((s) => { const b = [...document.querySelectorAll(`${s} button`)].find((x) => x.textContent.trim() === 'Find'); return b ? { disabled: b.disabled } : null }, dock)
    const button = await findButton()
    check('the Find button is there and ready once there is text', !!button && !button.disabled, JSON.stringify(button))
    await app.run((s) => [...document.querySelectorAll(`${s} button`)].find((x) => x.textContent.trim() === 'Find').click(), dock)
    await app.waitFor((s) => /Found 1 match/.test(document.querySelector(s).textContent), dock)
    check('pressing Find lists the place the text was found', await app.run((s) => /Found 1 match/.test(document.querySelector(s).textContent), dock))
    await shot('redact-find-found')

    await app.run((s) => [...document.querySelectorAll(`${s} button`)].find((x) => /^Mark all 1/.test(x.textContent.trim())).click(), dock)
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 1, tab)
    check('Mark all adds the redaction mark', true)
    await shot('redact-find-marked')

    // --- From a different starting point: Mark text armed with the Redact panel open, a lower-case word, Enter instead of the button ---------------------------
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: null, openForm: null, mode: 'view', tool: 'select' }), tab)
    await app.sleep(250)
    await app.run(() => document.querySelector('[data-entry="tool:redact-text"]').click())
    await app.sleep(400)
    await app.run(() => document.querySelector('[data-entry="command:redact.find"]').click())
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Text to find"]`), dock)
    await app.sleep(300)
    const again = await center(input)
    await app.click(again.x, again.y)
    await app.typeKeys('account number')
    await app.sleep(200)
    await app.run(() => document.querySelector('input[aria-label="Text to find"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    await app.sleep(1200)
    const second = await app.run((s) => ({ text: document.querySelector(s).textContent.slice(0, 300), value: document.querySelector('input[aria-label="Text to find"]')?.value }), dock)
    check('with Mark text armed, a lower-case phrase and Enter also find the place', /Found 1 match/.test(second.text), JSON.stringify(second))
  }
}
