// The Link and Button forms on the shared pieces: where it goes is an icon track, the row under it names what to type, the button
// is off (with its reason) until the destination is usable, and the look is a three-word track.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Link and Button forms: destination track, reasons, look',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'link-form.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const open = async (form) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: 'edit', openForm: a.form, workbench: 'edit' }), { tab, form })
      await app.waitFor((s) => !!document.querySelector(`${s} [data-task-form]`), dock)
      await app.sleep(300)
    }
    const form = () =>
      app.run((s) => {
        const root = document.querySelector(s)
        const track = [...root.querySelectorAll('[role="group"][aria-label="Destination type"] button')].map((b) => `${b.getAttribute('aria-label')}:${b.getAttribute('aria-pressed')}`)
        const apply = [...root.querySelectorAll('[data-task-form] button')].find((b) => /^Add (link|button)$/.test(b.textContent))
        return {
          track,
          labels: [...root.querySelectorAll('[data-task-form] *')].filter((e) => e.children.length === 0 && e.textContent.trim() !== '').map((e) => e.textContent.trim()),
          disabled: apply?.disabled,
          note: root.querySelector('[data-apply-note]')?.textContent ?? null,
          selects: root.querySelectorAll('select').length
        }
      }, dock)
    const type = async (selector, value) => {
      await app.run((a) => {
        const el = document.querySelector(a.selector)
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, a.value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, { selector, value })
      await app.sleep(200)
    }

    await open('link')
    let f = await form()
    check('Goes to is a track of five icon buttons, the web address chosen, and there is no dropdown in the form', f.track.join() === 'A web address:true,An email address:false,A phone number:false,A text message:false,A page in this document:false' && f.selects === 0, JSON.stringify(f))
    check('the form says what it applies to', f.labels.includes('3 pages'))
    check('the button is off and says what to type', f.disabled === true && /web address/i.test(f.note ?? ''), JSON.stringify({ d: f.disabled, n: f.note }))
    await type(`${dock} input[aria-label="Web address"]`, 'https://example.com')
    f = await form()
    check('a usable address turns it on, and the line under it says what happens next', f.disabled === false && /drag a rectangle/i.test(f.note ?? ''), JSON.stringify({ d: f.disabled, n: f.note }))

    await app.run((s) => document.querySelector(`${s} [role="group"][aria-label="Destination type"] button[aria-label="A phone number"]`).click(), dock)
    await app.sleep(250)
    f = await form()
    check('choosing a phone number changes the row under it and turns the button off again', f.labels.includes('Phone number') && !f.labels.includes('Web address') && f.disabled === true, JSON.stringify({ d: f.disabled }))
    await app.run((s) => document.querySelector(`${s} [role="group"][aria-label="Destination type"] button[aria-label="A page in this document"]`).click(), dock)
    await app.sleep(250)
    check('a page in this document asks for a page number (1 to 3) and is ready with page 1', (await app.run((s) => document.querySelector(`${s} input[aria-label="Page"]`)?.value, dock)) === '1' && (await form()).disabled === false)

    // The look.
    const looks = await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Appearance"] button`)].map((b) => `${b.textContent.trim()}:${b.getAttribute('aria-pressed')}`), dock)
    check('Appearance is a three-word track, Invisible chosen', looks.join() === 'Invisible:true,Underline:false,Box:false', looks.join())
    await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Appearance"] button`)].find((b) => b.textContent.trim() === 'Underline').click(), dock)
    await app.sleep(250)
    check('Underline brings in the colour dots', await app.run((s) => !!document.querySelector(`${s} [role="group"][aria-label="Link color"]`), dock))
    await shot('p5-link')

    // The button form.
    await open('button')
    f = await form()
    check('the Button form has the same destination track and a caption', f.track.length === 5 && f.labels.includes('Caption') && f.disabled === true, JSON.stringify({ track: f.track.length, d: f.disabled }))
    await type(`${dock} input[aria-label="Caption"]`, '')
    f = await form()
    check('an empty caption says so', /caption/i.test(f.note ?? ''), String(f.note))
  }
}
