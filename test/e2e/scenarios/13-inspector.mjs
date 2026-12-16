// The Inspector (phase R4): the document, the selected annotation, and the tool panels in one dock, plus an
// audit that no tool panel or option form spills sideways out of it.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Inspector: document, annotation, tool panels, width audit',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const copy = (name, source) => {
      const target = join(work, name)
      copyFileSync(source, target)
      return target
    }


    const tabId = await openDoc(copy('insp-report.pdf', pdfs.report))
    const dock = '[data-frame-layer]:not([aria-hidden="true"]) [data-frame="inspector"]'
    const exists = (selector) => app.run((s) => !!document.querySelector(s), selector)
    const text = (selector) => app.run((s) => document.querySelector(s)?.textContent ?? null, selector)
    const click = (selector) => app.run((s) => document.querySelector(s).click(), selector)
    const view = () => app.run((id) => { const v = window.__studio.workspace.getState().views[id]; return { open: v.inspectorOpen, left: v.leftPanel } }, tabId)
    const annotations = () => app.run((id) => { const s = window.__studio; return s.markupFns.allAnnotations(s.markup.getState().docs[id]) }, tabId)
    const setValue = (selector, value, event) =>
      app.run(
        (a) => {
          const el = document.querySelector(a.selector)
          const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, a.value)
          el.dispatchEvent(new Event(a.event, { bubbles: true }))
        },
        { selector, value, event }
      )

    // --- The document -----------------------------------------------------------------------------------------------------------------
    check('the Inspector is closed to begin with', !(await exists(dock)))
    check('the toolbar has a Details toggle, not pressed', (await app.run(() => document.querySelector('button[aria-label="Side panel"]')?.getAttribute('aria-pressed'))) === 'false')
    await click('button[aria-label="Side panel"]')
    await app.waitFor((s) => !!document.querySelector(`${s} [data-inspector="document"]`), dock)
    const body = await text(`${dock} [data-inspector="document"]`)
    check('Details shows the document: name, pages, page size and protection', /insp-report\.pdf/.test(body) && /Pages3/.test(body.replace(/\s/g, '')) && /8\.50/.test(body) && /Not protected/.test(body), body.slice(0, 200))
    check('with the toggle pressed', (await app.run(() => document.querySelector('button[aria-label="Side panel"]').getAttribute('aria-pressed'))) === 'true')
    check('and a "no digital signatures" line with a way to sign', /no digital signatures/.test(body) && /Sign with a digital ID/.test(body))
    const doc = await app.run((d) => {
      const root = document.querySelector(`${d} [data-inspector="document"]`)
      const buttons = [...root.querySelectorAll('[role="group"] button')]
      const folder = [...root.querySelectorAll('dt')].find((t) => t.textContent.trim() === 'Folder')?.nextElementSibling
      return { buttons: buttons.map((b) => ({ name: b.textContent.trim(), icon: !!b.querySelector('svg') })), outline: buttons.some((b) => /outline/i.test(b.className) && false), folderTitle: folder?.getAttribute('title') ?? '', folderLines: folder ? Math.round(folder.getBoundingClientRect().height / parseFloat(getComputedStyle(folder).lineHeight || '20')) : 0 }
    }, dock)
    check('the document actions are labelled buttons with an icon each', doc.buttons.length >= 4 && doc.buttons.every((b) => b.icon && b.name !== ''), JSON.stringify(doc.buttons))
    check('a long folder path shows at most two lines and the whole path on hover', doc.folderTitle.length > 0 && doc.folderLines <= 2, JSON.stringify({ title: doc.folderTitle.slice(0, 30), lines: doc.folderLines }))
    await shot('inspector-document')
    await click('button[aria-label="Side panel"]')
    await app.waitFor((s) => !document.querySelector(s), dock)
    check('the toggle closes it again', true)

    // --- An annotation -----------------------------------------------------------------------------------------------------------------
    await app.run(async (id) => {
      const s = window.__studio
      const f = s.annotationFactory
      await s.edits.addAnnotation(id, 0, f.shape('rectangle', 0, f.rect(80, 120, 140, 70), { color: '#E81123', width: 2, opacity: 1, fontSize: 14 }))
    }, tabId)
    check('selecting an annotation does not open the Inspector by itself', !(await exists(dock)))
    await app.waitFor(() => !!document.querySelector('[data-annotation-ui] button[aria-label="Properties"]'))
    await click('[data-annotation-ui] button[aria-label="Properties"]')
    await app.waitFor((s) => !!document.querySelector(`${s} [data-inspector="annotation"]`), dock)
    check('Properties on the floating bar opens the annotation in the Inspector', (await text(`${dock} [role="region"]`))?.includes('Rectangle') === true)

    // A real click in the panel (a script's .click() sends no pointer events) must not put the selection away and fall back to the document.
    for (const where of ['h2', 'section[aria-label="Appearance"]', 'section[aria-label="Details"]']) {
      const at = await app.run((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left + 12, y: r.top + 12 } }, `${dock} ${where}`)
      await app.click(at.x, at.y)
      await app.sleep(250)
      check(`clicking in the annotation panel (${where}) keeps the annotation selected and its panel open`, (await exists(`${dock} [data-inspector="annotation"]`)) && !(await exists(`${dock} [data-inspector="document"]`)))
    }
    const swatch = await app.run((s) => { const buttons = document.querySelectorAll(`${s} [role="group"][aria-label="Color"] button`); const b = buttons[5]; b.click(); const [r, g, bl] = getComputedStyle(b).backgroundColor.match(/\d+/g).map(Number); return '#' + [r, g, bl].map((n) => n.toString(16).padStart(2, '0')).join('') }, dock)
    await app.waitFor(async (hex) => { const s = window.__studio; const id = s.workspace.getState().activeTabId; return s.markupFns.allAnnotations(s.markup.getState().docs[id])[0]?.strokeColor?.toLowerCase() === hex.toLowerCase() }, swatch)
    check(`choosing a colour changes the rectangle (${swatch})`, true)
    await app.run((q) => document.querySelector(`${q} input[aria-label="Line width"]`).focus(), dock)
    await setValue(`${dock} input[aria-label="Line width"]`, '6', 'input')
    await app.run((q) => document.querySelector(`${q} input[aria-label="Line width"]`).blur(), dock)
    await app.waitFor(async () => { const s = window.__studio; const id = s.workspace.getState().activeTabId; return s.markupFns.allAnnotations(s.markup.getState().docs[id])[0]?.strokeWidth === 6 })
    check('choosing a thickness changes it', true)
    await setValue(`${dock} input[type="range"]`, '50', 'input')
    await app.waitFor(async () => { const s = window.__studio; const id = s.workspace.getState().activeTabId; const o = s.markupFns.allAnnotations(s.markup.getState().docs[id])[0]?.opacity; return Math.abs(o - 0.5) < 0.02 })
    check('the opacity slider changes it', true)
    await app.run((s) => document.querySelector(`${s} textarea[aria-label="Comment"]`).focus(), dock)
    await setValue(`${dock} textarea[aria-label="Comment"]`, 'Check this figure', 'input')
    await app.run((s) => document.querySelector(`${s} textarea[aria-label="Comment"]`).blur(), dock)
    await app.waitFor(async () => { const s = window.__studio; const id = s.workspace.getState().activeTabId; return s.markupFns.allAnnotations(s.markup.getState().docs[id])[0]?.contents === 'Check this figure' })
    check('typing a comment and leaving the box saves it', true)
    await shot('inspector-annotation')
    await app.run((id) => window.__studio.edits.undo(id), tabId)
    await app.waitFor(async () => { const s = window.__studio; const id = s.workspace.getState().activeTabId; return s.markupFns.allAnnotations(s.markup.getState().docs[id])[0]?.contents !== 'Check this figure' })
    check('each change is one undoable step', true)

    // Undo leaves nothing selected: select the rectangle again.
    await app.run((id) => {
      const s = window.__studio
      s.edits.selectAnnotation(id, s.markupFns.allAnnotations(s.markup.getState().docs[id])[0].id)
    }, tabId)
    // Undo let the shape go, and the Inspector that was open on it went with it: Properties brings it back.
    await app.waitFor(() => !!document.querySelector('[data-annotation-ui] button[aria-label="Properties"]'))
    await click('[data-annotation-ui] button[aria-label="Properties"]')
    await app.waitFor((s) => !!document.querySelector(`${s} [data-inspector="annotation"]`), dock)
    await app.run((s) => [...document.querySelectorAll(`${s} button`)].find((b) => b.textContent.trim() === 'Delete').click(), dock)
    await app.waitFor(async () => { const s = window.__studio; const id = s.workspace.getState().activeTabId; return s.markupFns.allAnnotations(s.markup.getState().docs[id]).length === 0 })
    await app.waitFor((s) => !document.querySelector(s), dock)
    check('Delete removes it and the Inspector that was open on it closes (it does not fall back to the document)', true)

    // --- Tool panels share the dock --------------------------------------------------------------------------------------------------
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { inspectorOpen: false }), tabId)
    await app.run(() => window.__studio.actions.launchTool('edit'))
    await app.waitFor((s) => document.querySelector(`${s} section[aria-label]`)?.getAttribute('aria-label') === 'Edit', dock)
    check('opening the Edit tool puts its panel in the dock, which opens by itself', (await view()).left === 'edit')
    await click('button[aria-label="Side panel"]')
    await app.waitFor((s) => !document.querySelector(s), dock)
    check('the toggle closes a tool panel too', (await view()).left === null)

    // --- Width audit: nothing spills out of the dock ---------------------------------------------------------------------------------------
    const targets = await app.run(() => {
      const items = []
      for (const tool of window.__studio.sharedTools.TOOLS) {
        if (!tool.panel) continue
        items.push({ panel: tool.id })
        for (const section of tool.panel) for (const item of section.items) if (item.form) items.push({ panel: tool.id, form: item.form })
      }
      for (const panel of ['edit', 'convert', 'esign']) items.push({ panel })
      return items
    })
    const spill = []
    for (const target of targets) {
      await app.run(
        (a) => {
          const s = window.__studio.workspace.getState()
          s.patchView(s.activeTabId, { leftPanel: a.panel, openForm: a.form ?? null })
        },
        target
      )
      await app.sleep(350)
      const result = await app.run((s) => {
        const element = document.querySelector(s)
        if (!element) return { missing: true }
        const box = element.getBoundingClientRect()
        const offenders = []
        for (const child of element.querySelectorAll('*')) {
          if (child.closest('[role="separator"]')) continue
          const r = child.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(`${child.tagName.toLowerCase()} "${(child.getAttribute('aria-label') || child.textContent || '').trim().slice(0, 28)}"`)
        }
        const aside = element.querySelector("section[aria-label]")
        return { missing: false, offenders: offenders.slice(0, 3), sideways: aside ? aside.scrollWidth > aside.clientWidth + 1 : false }
      }, dock)
      const name = `${target.panel}${target.form ? ` / ${target.form}` : ''}`
      if (result.missing) spill.push(`${name}: dock missing`)
      else if (result.offenders.length || result.sideways) spill.push(`${name}: ${result.sideways ? 'scrolls sideways; ' : ''}${result.offenders.join(', ')}`)
    }
    check(`none of the ${targets.length} tool panels and option forms spills out of the dock`, spill.length === 0, spill.join('\n'))
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: null, openForm: null }), tabId)
  }
}
