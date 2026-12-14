// Protect, Remove hidden information and the Redact forms on the shared pieces: each says what it applies to (where it is the
// first thing in the panel), what its button will do, and why the button is off, in words that change with what is missing.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Protect, sanitize and redact forms: reasons and summaries',
  async run({ app, check, pdfs, work, openDoc }) {
    const target = join(work, 'security-forms.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const open = async (patch) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, mode: 'view', tool: 'select', ...a.patch }), { tab, patch: { workbench: 'edit', ...patch } })
      await app.waitFor((s) => !!document.querySelector(`${s} [data-task-form]`), dock)
      await app.sleep(400)
    }
    const type = async (selector, value) => {
      await app.run((a) => {
        const el = document.querySelector(a.selector)
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, a.value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, { selector, value })
      await app.sleep(200)
    }
    const state = (label) =>
      app.run((a) => {
        const root = document.querySelector(a.dock)
        const apply = [...root.querySelectorAll('[data-task-form] button')].find((b) => b.textContent.trim() === a.label)
        return { disabled: apply?.disabled, note: root.querySelector('[data-apply-note]')?.textContent ?? null, applies: root.querySelector('[role="status"][aria-label="Applies to"]')?.textContent ?? null }
      }, { dock, label })
    const clickText = (text) => app.run((a) => [...document.querySelectorAll(`${a.dock} label`)].find((l) => l.textContent.trim().startsWith(a.text)).click(), { dock, text })

    // --- Protect -------------------------------------------------------------------------------------------------------------
    await open({ leftPanel: 'protect', openForm: 'protect' })
    let s = await state('Apply protection')
    check('Protect says what it applies to', /security-forms\.pdf/.test(s.applies ?? '') && /3 pages/.test(s.applies ?? ''), s.applies ?? 'none')
    check('with nothing chosen the button is off and says what to choose', s.disabled === true && /Set a password/.test(s.note ?? ''), JSON.stringify(s))
    await clickText('Require a password to open')
    await app.waitFor((q) => !!document.querySelector(`${q} input[aria-label="Open password"]`), dock)
    s = await state('Apply protection')
    check('ticking Password to open asks for the password', s.disabled === true && /Enter the password/.test(s.note ?? ''), s.note ?? '')
    await type(`${dock} input[aria-label="Open password"]`, 'abc')
    await type(`${dock} input[aria-label="Confirm open password"]`, 'abd')
    s = await state('Apply protection')
    check('two different passwords say so', /don’t match/.test(s.note ?? ''), s.note ?? '')
    await type(`${dock} input[aria-label="Confirm open password"]`, 'abc')
    s = await state('Apply protection')
    check('matching passwords turn it on, and the line says when the protection is written', s.disabled === false && /takes effect when you save/.test(s.note ?? ''), JSON.stringify(s))

    // --- Remove hidden information ---------------------------------------------------------------------------------------------
    await open({ leftPanel: 'protect', openForm: 'sanitize' })
    await app.waitFor((q) => document.querySelectorAll(`${q} input[type="checkbox"]`).length >= 6, dock)
    s = await state('Remove selected')
    check('Remove hidden information says what it applies to and what it will do', /3 pages/.test(s.applies ?? '') && /Removes the selected items/.test(s.note ?? ''), JSON.stringify(s))

    // --- Redact: Find is a section of the panel, with its reason beside the button ---------------------------------------------------------------
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: 'redact', openForm: 'redact-find', mode: 'redact', tool: 'select', workbench: 'protect' }), tab)
    await app.waitFor((q) => !!document.querySelector(`${q} input[aria-label="Text to find"]`), dock)
    await app.sleep(300)
    const findState = () => app.run((q) => { const root = document.querySelector(q); const find = [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Find'); return { disabled: find?.disabled, text: root.querySelector('section[aria-label="Find"]')?.textContent ?? '' } }, dock)
    s = await findState()
    check('Find: off with the reason until there is something to find', s.disabled === true && /Type the word or phrase/.test(s.text), JSON.stringify(s))
    await type(`${dock} input[aria-label="Text to find"]`, 'report')
    s = await findState()
    check('typing something turns it on and the section says where it looks', s.disabled === false && /every page/.test(s.text), JSON.stringify(s))
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { openForm: 'redact-review' }), tab)
    await app.sleep(300)
    const apply = await app.run((q) => [...document.querySelectorAll(`${q} button`)].find((b) => b.textContent.trim() === 'Apply redactions')?.disabled, dock)
    check('Review marks: Apply redactions is off while nothing is marked', apply === true)
  }
}
