// The Edit, Forms and Sign panels on the kit (phase O5): sentence-case sections, the shared colour dots (with a transparent one),
// the shared size field, and nothing the toolbar repeats.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Edit, Forms and Sign panels on the kit',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'o5.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const reset = async (workbench) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', workbench: a.workbench }), { tab, workbench })
      await app.sleep(250)
    }
    const press = async (key) => {
      await app.waitFor((k) => !!document.querySelector(`[data-entry="${k}"]:not([disabled])`), key)
      await app.run((k) => document.querySelector(`[data-entry="${k}"]`).click(), key)
      await app.waitFor((s) => !!document.querySelector(s), dock)
      await app.sleep(350)
    }
    const dockText = () => app.run((s) => document.querySelector(s).textContent, dock)

    // --- Edit: the context section is a kit section, and with nothing selected it says what to do -------------------------------------------------------
    await reset('edit')
    await app.run((a) => window.__studio.actions.enterMode(a.tab, 'edit', 'edit-text'), { tab })
    await app.waitFor((s) => !!document.querySelector(s), dock)
    await app.sleep(300)
    const edit = await app.run((s) => ({ title: document.querySelector(`${s} h2`)?.textContent.trim(), text: document.querySelector(s).textContent, caps: [...document.querySelectorAll(`${s} *`)].filter((el) => el.children.length === 0 && /^[A-Z ]{6,}$/.test(el.textContent.trim())).map((el) => el.textContent.trim()) }), dock)
    check('the Edit panel is titled Select text and objects and, with nothing selected, says to click text or an object', edit.title === 'Select text and objects' && /Click text or an object/.test(edit.text), JSON.stringify(edit).slice(0, 200))
    check('and has no capital-letter section labels', edit.caps.length === 0, edit.caps.join())
    await shot('o5-edit')

    // --- Forms: Prepare a form --------------------------------------------------------------------------------------------------------------------------
    await reset('forms')
    await press('command:tool.prepare-form')
    const forms = await app.run((s) => {
      const el = document.querySelector(s)
      return {
        title: el.querySelector('h2')?.textContent.trim(),
        sections: [...el.querySelectorAll('section[aria-label]')].map((x) => x.getAttribute('aria-label')),
        components: [...el.querySelectorAll('button[aria-pressed]')].map((b) => b.textContent.trim()).filter(Boolean),
        caps: [...el.querySelectorAll('*')].filter((x) => x.children.length === 0 && /^[A-Z ]{6,}$/.test(x.textContent.trim())).map((x) => x.textContent.trim())
      }
    }, dock)
    check('Prepare a form has sentence-case titles for Add content and Add form components', forms.sections.includes('Add content') && forms.sections.includes('Add form components') && forms.caps.length === 0, JSON.stringify(forms))
    check('and the nine form components to pick', forms.components.length >= 9 && forms.components.includes('Text field') && forms.components.includes('Digital signature'), forms.components.join())
    await app.run((s) => document.querySelector(`${s} button[aria-label="Defaults for new fields"]`).click(), dock)
    await app.waitFor(() => !!document.querySelector('[role="group"][aria-label="Background color"]'))
    const defaults = await app.run(() => ({
      swatches: [...document.querySelectorAll('[role="group"][aria-label="Background color"] button')].map((b) => b.getAttribute('aria-label')),
      size: !!document.querySelector('[role="group"][aria-label="Font size"] input'),
      radio: !!document.querySelector('input[aria-label="Radio group for new buttons"]')
    }))
    check('the field defaults use the shared colour dots (with a transparent one), the shared size field and a labelled grid', defaults.swatches.length >= 3 && defaults.swatches.includes('Background: Transparent') && defaults.size && defaults.radio, JSON.stringify(defaults))
    await app.run(() => [...document.querySelectorAll('[role="group"][aria-label="Background color"] button')].find((b) => b.getAttribute('aria-label') !== 'Background: Transparent').click())
    await app.sleep(150)
    check('choosing a background changes the default for new fields', await app.run(() => window.__studio.formauthor.useFormAuthor.getState().fill !== 'transparent'))
    await shot('o5-forms-defaults')
    await app.run(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await reset('read')

    // --- Sign: the panel is the saved signatures, not a second set of toolbar tools --------------------------------------------------------------------
    await reset('forms')
    await press('tool:fs-signature')
    const sign = await app.run((s) => {
      const el = document.querySelector(s)
      return { title: el.querySelector('h2')?.textContent.trim(), sections: [...el.querySelectorAll('section[aria-label]')].map((x) => x.getAttribute('aria-label')), buttons: [...el.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.textContent).trim()) }
    }, dock)
    check('the E-Sign panel has one section, Signatures and initials, with Add signature and Add initials', sign.title === 'Sign' && sign.sections.includes('Signatures and initials') && sign.buttons.includes('Add signature') && sign.buttons.includes('Add initials'), JSON.stringify(sign))
    check('and none of the field marks that are on the Forms & Sign toolbar', !sign.buttons.some((name) => /Checkmark|Crossmark|Dot|Type text/.test(name)), sign.buttons.join())
    await shot('o5-sign')

    // --- One rule for every Fill & sign tool: it opens the panel, it is the only lit button, and closing the panel puts it away -------------------------------------------
    const lit = () => app.run(() => [...document.querySelectorAll('[data-frame="workbench"] [data-strip] button[aria-pressed="true"]')].map((el) => el.getAttribute('data-entry')))
    const state = () => app.run((id) => { const v = window.__studio.workspace.getState().views[id]; return { tool: v.tool, mode: v.mode, left: v.leftPanel, wb: v.workbench } }, tab)
    for (const tool of ['fs-text', 'fs-check', 'fs-signature', 'fs-initials']) {
      await reset('forms')
      await app.run((a) => window.__studio.actions.enterMode(a.tab, 'fillsign', a.tool), { tab, tool })
      await app.sleep(350)
      const s = await state()
      const on = await lit()
      check(`arming ${tool} opens the Fill and sign panel and lights only its own button`, s.left === 'esign' && s.tool === tool && on.length === 1 && on[0] === `tool:${tool}`, JSON.stringify({ s, on }))
    }
    await app.run((s) => document.querySelector(`${s} button[aria-label="Close panel"], ${s} button[aria-label^="Close "]`).click(), dock)
    await app.sleep(300)
    const closedSign = await state()
    check('closing the panel puts the tool away: Select, still in Forms & Sign, nothing lit', closedSign.tool === 'select' && closedSign.left === null && closedSign.wb === 'forms' && (await lit()).length === 0, JSON.stringify(closedSign))
    await app.run((id) => window.__studio.actions.enterMode(id, 'fillsign', 'fs-text'), tab)
    await app.sleep(250)
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { mode: 'view', tool: 'select' }), tab)
    await app.sleep(250)
    check('putting the tool away by choosing Select closes the panel too', (await state()).left === null)
    await app.run((id) => window.__studio.actions.enterMode(id, 'fillsign', 'fs-text'), tab)
    await app.sleep(250)
    await app.run(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await app.sleep(300)
    check('Esc puts the Fill and sign tool away and closes its panel', (await state()).left === null && (await state()).tool === 'select')

    // --- Sign and Initials with nothing saved: the panel opens (no modal), says what to do, and a click on the page asks -----------------------------------------
    await app.run(() => window.__studio.signatureStore.useSignatures.setState({ signatures: [], chosen: {} }))
    for (const key of ['tool:fs-signature', 'tool:fs-initials']) {
      await reset('forms')
      await app.run((k) => document.querySelector(`[data-entry="${k}"]`).click(), key)
      await app.sleep(400)
      const s = await state()
      const text = await dockText()
      const modal = await app.run(() => !!document.querySelector('[role="dialog"]'))
      check(`${key} with nothing saved opens the Fill and sign panel, lights its button and shows no dialog`, s.left === 'esign' && s.tool === key.slice(5) && !modal && /saved yet\. Add one to place it/.test(text), JSON.stringify({ s, modal, text: text.slice(0, 120) }))
    }

    // --- Check signatures says something when there is nothing to check ------------------------------------------------------------------------------------------------
    await reset('forms')
    await app.run((id) => window.__studio.commands.runCommand('sign.validate'), tab)
    await app.waitFor(() => /no digital signatures/i.test(document.body.textContent))
    check('Check signatures on a document without signatures says so', true)
    await reset('read')
    check('the dock text never shows an OTHER OPTIONS list (spot check)', !/OTHER OPTIONS/.test(await dockText().catch(() => '')))
  }
}
