// What the right panel does once something has been placed (Keep this tool selected is off): it never falls back to the document's properties.
//   - a comment or drawing is selected, so the Inspector opens on it and goes when it is let go;
//   - a Fill & Sign mark has nothing to customize, so the panel goes with the tool;
//   - a signature or initials leave the Sign panel as it was (nothing in use, nothing lit), to pick or add another.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

export default {
  name: 'After placing: the right panel follows what was placed',
  async run({ app, check, pdfs, work, openDoc }) {
    const target = join(work, 'after-placing.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    await app.setViewport(1800, 900, 1)
    const dock = '[data-frame="inspector"]'
    const exists = (selector) => app.run((s) => !!document.querySelector(s), selector)
    const state = () => app.run((id) => { const v = window.__studio.workspace.getState().views[id]; return { mode: v.mode, tool: v.tool, left: v.leftPanel, form: v.openForm, open: v.inspectorOpen, wb: v.workbench } }, tab)
    const lit = () => app.run(() => [...document.querySelectorAll('[data-frame="workbench"] [data-strip] button[aria-pressed="true"]')].map((b) => b.getAttribute('data-entry')))
    const title = () => app.run((s) => document.querySelector(`${s} h2`)?.textContent.trim() ?? null, dock)
    const pageBox = () => app.run(() => { const r = document.querySelector('[aria-label^="Document "] canvas')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null })
    const reset = async (workbench) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, inspectSelection: false, mode: 'view', tool: 'select', pinTool: false, workbench: a.workbench }), { tab, workbench })
      await app.run((id) => window.__studio.markup.getState().patch(id, { selectedId: null }), tab)
      await app.sleep(300)
    }
    const arm = async (mode, tool) => {
      await app.run((a) => window.__studio.actions.enterTool(a.tab, a.mode, a.tool), { tab, mode, tool })
      await app.sleep(350)
    }

    // --- A drawing: the Inspector opens on it, and goes when it is let go -----------------------------------------------------------------------------
    await reset('annotate')
    await arm('comment', 'rectangle')
    { const b = await pageBox(); await app.drag(b.x + b.w * 0.2, b.y + b.h * 0.4, b.x + b.w * 0.5, b.y + b.h * 0.5) }
    await app.waitFor((s) => !!document.querySelector(`${s} [data-inspector="annotation"]`), dock)
    let s = await state()
    check('placing a rectangle puts the tool away and opens the Inspector on it', s.mode === 'view' && s.tool === 'select' && (await exists(`${dock} [data-inspector="annotation"]`)) && !(await exists(`${dock} [data-inspector="document"]`)), JSON.stringify(s))
    check('and no button is lit', (await lit()).length === 0)
    { const b = await pageBox(); await app.click(b.x + b.w * 0.8, b.y + b.h * 0.9) }
    await app.sleep(500)
    check('clicking away lets it go and the dock closes (it does not fall back to the document)', !(await exists(dock)) && !(await state()).open)

    // --- Another tool takes over from that Inspector --------------------------------------------------------------------------------------------------
    await reset('annotate')
    await arm('comment', 'rectangle')
    { const b = await pageBox(); await app.drag(b.x + b.w * 0.2, b.y + b.h * 0.4, b.x + b.w * 0.5, b.y + b.h * 0.5) }
    await app.waitFor((q) => !!document.querySelector(`${q} [data-inspector="annotation"]`), dock)
    await arm('comment', 'ellipse')
    check('choosing another tool shows that tool\'s panel, not the placed item\'s', !(await exists(`${dock} [data-inspector="annotation"]`)) && (await exists(dock)) && !(await state()).open, JSON.stringify(await state()))

    // --- A Fill mark: nothing to customize, so the panel goes ---------------------------------------------------------------------------------------------
    await reset('forms')
    await arm('fillsign', 'fs-check')
    check('arming a check mark opens its panel', (await state()).left === 'esign' && (await title()) === 'Check mark')
    const at1 = await pageBox()
    await app.click(at1.x + at1.w * 0.4, at1.y + at1.h * 0.4)
    await app.sleep(900)
    s = await state()
    check('placing a check mark puts the tool away and closes the panel', s.mode === 'view' && s.tool === 'select' && s.left === null && !(await exists(dock)) && (await lit()).length === 0, JSON.stringify(s))

    // --- A signature: the Sign panel stays as it was, with nothing in use ---------------------------------------------------------------------------------
    await app.run((url) => window.__studio.signatureStore.useSignatures.setState({ signatures: [{ id: 'sig-test', kind: 'signature', dataUrl: url, width: 200, height: 80 }, { id: 'ini-test', kind: 'initials', dataUrl: url, width: 100, height: 60 }], chosen: {} }), PIXEL)
    await reset('forms')
    await arm('fillsign', 'fs-signature')
    check('arming Sign opens the Sign panel with the saved signature in use', (await title()) === 'Sign' && (await app.run((s) => /In use/.test(document.querySelector(s).textContent), dock)))
    const at2 = await pageBox()
    await app.click(at2.x + at2.w * 0.4, at2.y + at2.h * 0.35)
    await app.sleep(1200)
    s = await state()
    const text = await app.run((q) => document.querySelector(q)?.textContent ?? '', dock)
    check('placing a signature leaves the Sign panel as it was: same title, same list', s.mode === 'fillsign' && s.tool === 'select' && s.left === 'esign' && (await title()) === 'Sign' && /Signatures and initials/.test(text), JSON.stringify({ s, title: await title() }))
    check('and no signature or initials is in use, and no button is lit', !/In use/.test(text) && (await lit()).length === 0, text.slice(0, 160))
    // The placed signature is selected, so the first Esc lets it go and the next puts the panel away.
    for (let i = 0; i < 2 && (await state()).left; i++) {
      await app.run(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      await app.sleep(400)
    }
    s = await state()
    check('Esc then puts the Sign panel away', s.mode === 'view' && s.left === null && !(await exists(dock)), JSON.stringify(s))

    await app.run(() => window.__studio.signatureStore.useSignatures.setState({ signatures: [], chosen: {} }))

    // --- Properties on a shape that was already there: the Inspector follows that shape, not the document ------------------------------------------------
    const openProperties = async () => {
      await reset('annotate')
      await app.run(async (id) => {
        const s = window.__studio
        const f = s.annotationFactory
        const made = await s.edits.addAnnotation(id, 0, f.shape('rectangle', 0, f.rect(80, 120, 140, 70), { color: '#E81123', width: 2, opacity: 1, fontSize: 14 }))
        s.markup.getState().patch(id, { selectedId: made })
      }, tab)
      await app.waitFor(() => !!document.querySelector('[data-annotation-ui] button[aria-label="Properties"]'))
      await app.run(() => document.querySelector('[data-annotation-ui] button[aria-label="Properties"]').click())
      await app.waitFor((q) => !!document.querySelector(`${q} [data-inspector="annotation"]`), dock)
    }
    await openProperties()
    const away = await pageBox()
    await app.click(away.x + away.w * 0.8, away.y + away.h * 0.45)
    await app.sleep(500)
    check('Properties on an existing shape, then a click outside: the dock closes, it does not turn into the document', !(await exists(dock)) && !(await state()).open, JSON.stringify(await state()))

    const goTo = async (label) => {
      await app.run((l) => document.querySelector(`[data-frame="workbench"] [role="tab"][aria-label="${l}"]`).click(), label)
      await app.sleep(600)
    }
    for (const mode of ['Read', 'Forms & Sign', 'Pages', 'Protect', 'Convert']) {
      await openProperties()
      await goTo(mode)
      check(`Properties on an existing shape, then the ${mode} mode (no panel of its own): the dock closes`, !(await exists(dock)) && !(await state()).open, JSON.stringify(await state()))
    }
    await openProperties()
    await goTo('Edit')
    check('and in Edit the dock is Edit\'s panel, not the shape\'s properties', !(await exists(`${dock} [data-inspector="annotation"]`)) && (await state()).left === 'edit', JSON.stringify(await state()))
    await reset('read')
    await app.clearViewport()
  }
}
