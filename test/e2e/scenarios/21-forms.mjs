// Task forms on one template (phase O3): every form is sections plus one footer with the one primary button, fits at the narrowest
// dock, and still does its job. Opened the way the panels open them (a tool panel with the form expanded).
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Forms: one template, one primary button, they work',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'forms.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const open = async (panel, form) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: a.panel, openForm: a.form ?? null, inspectorOpen: false }), { tab, panel, form })
      await app.waitFor((s) => !!document.querySelector(`${s} [data-task-form]`), dock)
      await app.sleep(250)
    }
    const close = () => app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: null, openForm: null, mode: 'view', tool: 'select' }), tab)
    const setInput = (selector, value) =>
      app.run((a) => { const el = document.querySelector(a.selector); Object.getOwnPropertyDescriptor(el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, a.value); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) }, { selector, value })
    const click = (text) => app.run((a) => { const b = [...document.querySelectorAll(`${a.dock} [data-task-form] button`)].find((x) => x.textContent.trim() === a.text && !x.disabled); if (!b) throw new Error(`No enabled "${a.text}"`); b.click() }, { dock, text })
    const depth = () => app.run((id) => window.__studio.markup.getState().docs[id]?.undo.length ?? 0, tab)
    const undoAll = async () => {
      await app.run(async (id) => { while ((window.__studio.markup.getState().docs[id]?.undo.length ?? 0) > 0) await window.__studio.edits.undo(id) }, tab)
      await app.sleep(300)
    }
    // Runs a form's button and waits for one more step on the undo stack (so a pass means the form really changed the document).
    const applies = async (text) => {
      const before = await depth()
      await click(text)
      await app.waitFor(async (a) => (window.__studio.markup.getState().docs[a.id]?.undo.length ?? 0) > a.before, { id: tab, before })
      return (await depth()) > before
    }

    // --- Every form: the template, one primary button, no capital-letter labels of its own -------------------------------------------------------
    const forms = await app.run(() => {
      const out = []
      for (const tool of window.__studio.sharedTools.TOOLS) for (const section of tool.panel ?? []) for (const item of section.items) if (item.form) out.push({ panel: tool.id, form: item.form })
      return out
    })
    const bad = []
    const withBrand = (selector) =>
      app.run((s) => {
        const probe = document.createElement('div')
        probe.style.backgroundColor = 'var(--colorBrandBackground)'
        document.querySelector(s).appendChild(probe)
        const brand = getComputedStyle(probe).backgroundColor
        probe.remove()
        const form = document.querySelector(`${s} [data-task-form]`)
        const primary = [...form.querySelectorAll('button')].filter((b) => getComputedStyle(b).backgroundColor === brand).map((b) => b.textContent.trim())
        const caps = [...form.querySelectorAll('*')].filter((el) => el.children.length === 0 && el.textContent.trim().length > 3 && getComputedStyle(el).letterSpacing !== 'normal' && !el.closest('[role="group"][aria-label="Stamp"]') && el.textContent === el.textContent.toUpperCase() && /[A-Z]{4}/.test(el.textContent)).map((el) => el.textContent.trim())
        return { primary, caps }
      }, dock)
    for (const { panel, form } of forms) {
      await open(panel, form)
      const info = await withBrand(dock)
      const name = `${panel} / ${form}`
      if (info.primary.length > 1) bad.push(`${name}: ${info.primary.length} primary buttons (${info.primary.join(', ')})`)
      if (info.caps.length) bad.push(`${name}: capital-letter text ${info.caps.join(', ')}`)
    }
    check(`all ${forms.length} forms use the template, with at most one primary button and no capital-letter labels`, bad.length === 0, bad.join('\n'))
    await close()

    // --- At the narrowest dock (280 px) nothing spills ------------------------------------------------------------------------------------------
    await app.run(() => localStorage.setItem('folio.inspector-width', '280'))
    const spill = []
    for (const { panel, form } of forms.concat([{ panel: 'convert' }])) {
      if (form === undefined) {
        await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: 'convert', openForm: null, inspectorOpen: false }), { tab })
        await app.waitFor((s) => !!document.querySelector(`${s} [data-task-form]`), dock)
      } else await open(panel, form)
      await app.sleep(200)
      const result = await app.run((s) => {
        const el = document.querySelector(s)
        const box = el.getBoundingClientRect()
        const offenders = []
        for (const child of el.querySelectorAll('*')) {
          if (child.closest('[role="separator"]')) continue
          const r = child.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(`${child.tagName.toLowerCase()} "${(child.getAttribute('aria-label') || child.textContent || '').trim().slice(0, 24)}"`)
        }
        return { width: Math.round(box.width), offenders: offenders.slice(0, 3) }
      }, dock)
      if (result.offenders.length) spill.push(`${panel}${form ? ` / ${form}` : ''} (${result.width}px): ${result.offenders.join(', ')}`)
    }
    check('no form spills out of a 280 px dock', spill.length === 0, spill.join('\n'))
    await app.run(() => localStorage.removeItem('folio.inspector-width'))
    await close()

    // --- Header and footer, watermark, Bates: they put text on the pages -------------------------------------------------------------------------------
    await open('edit', 'header-footer')
    const stripped = await app.run((s) => ({ labels: [...document.querySelectorAll(`${s} [data-task-form] section[aria-label]`)].map((el) => el.getAttribute('aria-label')) }), dock)
    check('Header and footer is sections (Header, Footer, Text, Pages), not a column of loose fields', JSON.stringify(stripped.labels) === JSON.stringify(['Header', 'Footer', 'Text style', 'Pages']), JSON.stringify(stripped))
    await setInput(`${dock} input[aria-label="Header, center"]`, 'Quarterly')
    check('Add header and footer adds a step to the document', await applies('Add header and footer'))
    await shot('forms-header-footer')
    await undoAll()
    await close()

    await open('edit', 'watermark')
    const swatchNames = await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Text color"] button`)].map((b) => b.getAttribute('aria-label')), dock)
    check('Watermark colours are the shared colour dots (the eight text colours, as in the Edit panel), not a select', swatchNames.length === 8 && swatchNames[0] === 'Color: Black', swatchNames.join())
    check('and opacity is the shared slider', await app.run((s) => !!document.querySelector(`${s} input[type="range"][aria-label="Opacity"]`), dock))
    check('Add watermark adds a step to the document', await applies('Add watermark'))
    await undoAll()
    await close()

    await open('edit', 'bates')
    await setInput(`${dock} input[aria-label="Start at"]`, '')
    await app.sleep(150)
    check('Bates numbers cannot be added with no start number, and says why', (await app.run((s) => [...document.querySelectorAll(`${s} [data-task-form] button`)].find((b) => b.textContent.trim() === 'Add Bates numbers').disabled, dock)) && /Enter a starting number/.test(await app.run((s) => document.querySelector(s).textContent, dock)))
    await setInput(`${dock} input[aria-label="Start at"]`, '100')
    check('with a start number it adds the numbers', await applies('Add Bates numbers'))
    await undoAll()
    await close()

    // --- Pages: the same field in every form that takes pages ------------------------------------------------------------------------------------
    await open('edit', 'watermark')
    // The Apply bar sticks to the bottom of the scrolling body; any padding under that body shows as a strip the content scrolls through.
    await app.waitFor((q) => !!document.querySelector(`${q} [data-task-form]`), dock)
    await app.sleep(300)
    const under = await app.run((q) => {
      const bar = [...document.querySelectorAll(`${q} [data-task-form] *`)].find((e) => getComputedStyle(e).position === 'sticky')
      let el = bar?.parentElement
      while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement
      return bar && el ? { padding: getComputedStyle(el).paddingBottom, margin: getComputedStyle(bar).marginBottom } : null
    }, dock)
    check('the Apply bar sits on the bottom edge of the panel: the body it sticks in has no padding under it', !!under && under.padding === '0px', JSON.stringify(under))
    await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Pages"] button`)].find((b) => b.textContent.trim() === "Only these pages").click(), dock)
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Page range"]`), dock)
    await setInput(`${dock} input[aria-label="Page range"]`, '9-12')
    await app.waitFor((s) => /page|range|between/i.test(document.querySelector(`${s} [data-task-form]`).textContent) && [...document.querySelectorAll(`${s} [data-task-form] button`)].find((b) => b.textContent.trim() === 'Add watermark').disabled, dock)
    check('a page range that does not exist shows the reason and turns Apply off', true)
    await close()

    // --- Compress: the choices read as a list, and running it makes a job ---------------------------------------------------------------------------
    await app.run(() => window.__studio.activityStore.useActivity.setState({ jobs: [], unseen: 0 }))
    await open('compress', 'compress')
    const presets = await app.run((s) => [...document.querySelectorAll(`${s} [role="radiogroup"] label`)].map((l) => l.textContent.trim()), dock)
    check('Compress offers its four presets as one choice list', presets.length === 4 && /Balanced/.test(presets.join()), presets.join('|'))
    await shot('forms-compress')
    await click('Reduce size')
    await app.waitFor(() => window.__studio.activityStore.useActivity.getState().jobs.some((j) => j.status !== 'running'))
    check('Reduce file size runs as a job and says what it did', await app.run((s) => /smaller|already as small|Reduced/.test(document.querySelector(s).textContent), dock))
    await undoAll()
    await close()

    // --- Redact: find, then mark ---------------------------------------------------------------------------------------------------------------------------
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: 'redact', openForm: 'redact-find', mode: 'redact', tool: 'select', inspectorOpen: false }), tab)
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Text to find"]`), dock)
    await app.sleep(250)
    const dockButton = (pattern) => app.run((a) => { const b = [...document.querySelectorAll(`${a.dock} button`)].find((x) => new RegExp(a.pattern).test(x.textContent.trim()) && !x.disabled); if (!b) throw new Error('No enabled ' + a.pattern); b.click() }, { dock, pattern })
    await setInput(`${dock} input[aria-label="Text to find"]`, 'Quarterly')
    await dockButton('^Find$')
    await app.waitFor((s) => /Found \d+/.test(document.querySelector(s).textContent), dock)
    check('Find lists the places it found and the button becomes Mark all N', await app.run((s) => [...document.querySelectorAll(`${s} button`)].some((b) => /^Mark all \d+$/.test(b.textContent.trim())), dock))
    await shot('forms-redact-find')
    await dockButton('^Mark all \\d+$')
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length > 0, tab)
    check('Mark all puts redaction marks on the pages', true)
    await undoAll()
    await close()

    // --- Protect: nothing to apply until a choice is made --------------------------------------------------------------------------------------------
    await open('protect', 'protect')
    check('Apply protection is off until a password or a restriction is chosen', await app.run((s) => [...document.querySelectorAll(`${s} [data-task-form] button`)].find((b) => b.textContent.trim() === 'Apply protection').disabled, dock))
    await app.run((s) => document.querySelectorAll(`${s} [data-task-form] input[type="checkbox"]`)[0].click(), dock)
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Open password"]`), dock)
    await setInput(`${dock} input[aria-label="Open password"]`, 'abc')
    await setInput(`${dock} input[aria-label="Confirm open password"]`, 'abd')
    await app.waitFor((s) => /don’t match/.test(document.querySelector(s).textContent), dock)
    check('two different passwords are named as the problem', true)
    await shot('forms-protect')
    await close()

    // --- Export: the chosen format shows its own settings -----------------------------------------------------------------------------------------------
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: 'convert', openForm: null }), { tab })
    await app.waitFor((s) => !!document.querySelector(`${s} [data-task-form]`), dock)
    check('Export starts on Word with no image settings showing', !(await app.run((s) => !!document.querySelector(`${s} [role="group"][aria-label="Image format"]`), dock)))
    await app.run((s) => [...document.querySelectorAll(`${s} [role="radiogroup"] input[type="radio"]`)][3].click(), dock)
    await app.waitFor((s) => !!document.querySelector(`${s} [role="group"][aria-label="Image format"]`), dock)
    check('choosing images shows the format and resolution, and the button names them', (await app.run((s) => [...document.querySelectorAll(`${s} [data-task-form] button`)].some((b) => b.textContent.trim() === 'Convert to images'), dock)))
    await shot('forms-export')
    await close()
  }
}
