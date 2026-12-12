// Convert, Compress, Organize pages, Measure and Prepare a form on the shared pieces (phase 5c, batch 5).
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Convert, Compress, Organize, Measure and Prepare a form panels',
  async run({ app, check, pdfs, work, openDoc }) {
    const target = join(work, 'tool-panels.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const open = async (patch) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, mode: 'view', tool: 'select', organize: false, ...a.patch }), { tab, patch: { workbench: 'edit', ...patch } })
      await app.sleep(700)
    }
    const text = () => app.run((s) => document.querySelector(s)?.textContent ?? '', dock)
    const count = (selector) => app.run((a) => document.querySelectorAll(`${a.dock} ${a.selector}`).length, { dock, selector })

    // --- Compress ------------------------------------------------------------------------------------------------------------
    await open({ leftPanel: 'compress', openForm: 'compress' })
    const compress = await app.run((s) => ({ applies: document.querySelector(`${s} [role="status"][aria-label="Applies to"]`)?.textContent ?? '', note: document.querySelector(`${s} [data-apply-note]`)?.textContent ?? '', radios: document.querySelectorAll(`${s} input[type="radio"]`).length }), dock)
    check('Compress says what it applies to and what its button does, over four boxed choices', /tool-panels\.pdf/.test(compress.applies) && /this document/.test(compress.note) && compress.radios === 4, JSON.stringify(compress))

    // --- Convert -------------------------------------------------------------------------------------------------------------
    await open({ leftPanel: 'convert', openForm: null })
    await app.waitFor((s) => document.querySelectorAll(`${s} [role="radiogroup"] input[type="radio"]`).length === 5, dock)
    const radios = await app.run((s) => [...document.querySelectorAll(`${s} [role="radiogroup"] input[type="radio"]`)], dock).catch(() => null)
    void radios
    await app.run((s) => [...document.querySelectorAll(`${s} [role="radiogroup"] input[type="radio"]`)][3].click(), dock)
    await app.waitFor((s) => !!document.querySelector(`${s} [role="group"][aria-label="Image format"]`), dock)
    const images = await app.run((s) => ({
      format: [...document.querySelectorAll(`${s} [role="group"][aria-label="Image format"] button`)].map((b) => `${b.textContent.trim()}:${b.getAttribute('aria-pressed')}`).join(),
      dpi: [...document.querySelectorAll(`${s} [role="group"][aria-label="Resolution"] button`)].map((b) => `${b.textContent.trim()}:${b.getAttribute('aria-pressed')}`).join(),
      selects: document.querySelectorAll(`${s} select`).length,
      note: document.querySelector(`${s} [data-apply-note]`)?.textContent ?? ''
    }), dock)
    check('Image format and Resolution are tracks (PNG chosen, 150 dpi chosen), with no dropdowns left in Convert', images.format === 'PNG:true,JPEG:false' && images.dpi === '72:false,150:true,300:false' && images.selects === 0, JSON.stringify(images))
    check('and the line under it says the PDF is not changed', /PDF itself isn’t changed/.test(images.note), images.note)
    await app.run((s) => [...document.querySelectorAll(`${s} [role="radiogroup"] input[type="radio"]`)][1].click(), dock)
    await app.waitFor((s) => !!document.querySelector(`${s} [role="group"][aria-label="Slides"]`), dock)
    check('PowerPoint has a two-word Slides track', (await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Slides"] button`)].map((b) => b.textContent.trim()).join('|'), dock)) === 'Like the pages|Editable')

    // --- Organize pages ------------------------------------------------------------------------------------------------------
    await open({ leftPanel: 'organize', openForm: null, organize: true })
    await app.waitFor((s) => !!document.querySelector(`${s} [role="group"][aria-label="Select pages"]`), dock)
    const none = await text()
    check('Organize pages names what is selected, and offers All, Odd and Even as a track', /No pages selected/.test(none) && (await count('[role="group"][aria-label="Select pages"] button')) === 3 && (await count('select')) === 0, none.slice(0, 120))
    await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Select pages"] button`)].find((b) => b.textContent.trim() === 'Odd').click(), dock)
    await app.sleep(400)
    const odd = await app.run((s) => ({ label: document.querySelector(`${s} [aria-label="Pages selected"]`)?.textContent ?? '', pressed: [...document.querySelectorAll(`${s} [role="group"][aria-label="Select pages"] button[aria-pressed="true"]`)].map((b) => b.textContent.trim()).join() }), dock)
    check('Odd selects pages 1 and 3, says so, and is the pressed button', /Pages 1, 3/.test(odd.label) && odd.pressed === 'Odd', JSON.stringify(odd))

    // --- Measure -------------------------------------------------------------------------------------------------------------
    await open({ leftPanel: 'measure', openForm: null, mode: 'measure' })
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Length on the page"]`), dock)
    const measure = await app.run((s) => {
      const leaves = [...document.querySelectorAll(`${s} *`)].filter((e) => e.children.length === 0)
      return { scaleTitles: leaves.filter((e) => e.textContent.trim() === 'Scale').length, rows: ['On the page', 'In real life'].filter((t) => leaves.some((e) => e.textContent.trim() === t)), action: [...document.querySelectorAll(`${s} [role="group"][aria-label="Scale"] button`)].map((b) => b.textContent.trim()).join() }
    }, dock)
    check('Measure has one Scale title, labelled rows for the two lengths, and its action as a labelled button', measure.scaleTitles === 1 && measure.rows.length === 2 && measure.action === 'Set scale from a known length', JSON.stringify(measure))

    // --- Prepare a form ------------------------------------------------------------------------------------------------------
    await open({ leftPanel: 'prepare-form', openForm: null, mode: 'form' })
    await app.waitFor((s) => document.querySelectorAll(`${s} button[aria-pressed]`).length >= 9, dock)
    const tiles = await app.run((s) => {
      const b = [...document.querySelectorAll(`${s} button[aria-pressed]`)].filter((x) => /Text field|Image field|Checkbox|Radio button/.test(x.textContent))
      return b.map((x) => ({ name: x.textContent.trim(), top: Math.round(x.getBoundingClientRect().top), left: Math.round(x.getBoundingClientRect().left) }))
    }, dock)
    check('the form components are tiles two to a row', tiles.length === 4 && tiles[0].top === tiles[1].top && tiles[2].top === tiles[3].top && tiles[0].left < tiles[1].left && tiles[2].top > tiles[0].top, JSON.stringify(tiles))
    const sections = await app.run((s) => [...document.querySelectorAll(`${s} section[aria-label]`)].map((x) => x.getAttribute('aria-label')).join(), dock)
    check('Add content and Add form components are sections', /Add content/.test(sections) && /Add form components/.test(sections), sections)
  }
}
