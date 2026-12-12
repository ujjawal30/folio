// Redact, the way a person does it: press a button on the Protect toolbar, then drag on the page or select text.
// (07-redact covers find, mark, apply and that the text is really gone; this covers getting the marking tools into your hands.)
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Redact: the toolbar arms the marking tools, and they mark',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'redact-ui.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const state = () => app.run((id) => { const v = window.__studio.workspace.getState().views[id]; return { mode: v.mode, tool: v.tool, left: v.leftPanel, marks: window.__studio.security.redactionMarks(id).length } }, tab)
    const press = async (key) => {
      await app.waitFor((k) => !!document.querySelector(`[data-entry="${k}"]:not([disabled])`), key)
      await app.run((k) => document.querySelector(`[data-entry="${k}"]`).click(), key)
      await app.sleep(350)
    }
    const reset = async () => {
      await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: null, openForm: null, mode: 'view', tool: 'select', workbench: 'protect' }), tab)
      await app.sleep(250)
    }
    const pageBox = () => app.run(() => { const r = document.querySelector('[aria-label^="Document "] canvas')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null })

    // --- Mark area -----------------------------------------------------------------------------------------------------------------------------------
    await reset()
    check('the Protect toolbar has Mark text and Mark area', (await app.run(() => !!document.querySelector('[data-entry="tool:redact-text"]') && !!document.querySelector('[data-entry="tool:redact-area"]'))))
    await press('tool:redact-area')
    let s = await state()
    check('Mark area arms the area tool in Redact mode and opens the Redact panel', s.mode === 'redact' && s.tool === 'redact-area' && s.left === 'redact', JSON.stringify(s))
    const box = await pageBox()
    await app.drag(box.x + box.w * 0.2, box.y + box.h * 0.45, box.x + box.w * 0.6, box.y + box.h * 0.5)
    await app.sleep(500)
    s = await state()
    check('dragging on the page adds a redaction mark', s.marks === 1, JSON.stringify(s))
    check('and Apply redactions is now available', await app.run(() => !!document.querySelector('[data-entry="command:redact.apply"]:not([disabled])')))
    await shot('redact-marked')

    // The fill is chosen in one place: the panel. There is no options row under the toolbar.
    const swatches = await app.run(() => ({
      row: !!document.querySelector('[data-frame="tool-options"]'),
      dock: document.querySelectorAll('[data-frame="inspector"] [role="group"][aria-label="Fill"] button').length
    }))
    check('with the Redact panel open the fill swatches are in the panel and there is no options row', swatches.dock >= 3 && !swatches.row, JSON.stringify(swatches))

    // --- Removing marks: each one in the panel has a Remove button, and there is Remove all marks --------------------------------------------------------
    const inDock = (fn) => app.run(fn)
    check('the panel lists the mark with a Remove button', await inDock(() => !!document.querySelector('[data-frame="inspector"] button[aria-label="Remove mark: Page 1"]')))
    await app.run(() => document.querySelector('[data-frame="inspector"] button[aria-label="Remove mark: Page 1"]').click())
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 0, tab)
    check('Remove takes the mark away, and Apply has nothing to apply', await inDock(() => [...document.querySelectorAll('[data-frame="inspector"] button')].find((b) => /^Remove marked content/.test(b.textContent.trim()))?.disabled === true))
    await app.run((id) => window.__studio.edits.undo(id), tab)
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 1, tab)
    check('and Undo brings it back', true)
    s = await state()
    check('after Undo the Mark area tool is still armed', s.mode === 'redact' && s.tool === 'redact-area', JSON.stringify(s))
    await app.sleep(400)
    const box2 = await pageBox()
    await app.drag(box2.x + box2.w * 0.2, box2.y + box2.h * 0.25, box2.x + box2.w * 0.5, box2.y + box2.h * 0.3)
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 2, tab)
    await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] button')].find((b) => b.textContent.trim() === 'Remove all marks').click())
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 0, tab)
    check('Remove all marks clears them in one step', true)
    await app.run((id) => window.__studio.edits.undo(id), tab)
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 2, tab)
    check('and one Undo brings them all back', true)
    await app.run(() => document.querySelector('[data-frame="inspector"] button[aria-label="Remove mark: Page 1, mark 2"]').click())
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 1, tab)

    // --- Applying: the panel says where the marks stand and has the button -----------------------------------------------------------------------------
    const marksText = await app.run(() => document.querySelector('[data-frame="inspector"] section[aria-label="Marks"]')?.textContent ?? '')
    check('the Redact panel says one place is marked, with a button that names the result', /1 mark is ready/.test(marksText) && /Apply 1 redaction/.test(marksText), marksText)
    await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] button')].find((b) => b.textContent.trim() === 'Apply 1 redaction').click())
    await app.waitFor(() => [...document.querySelectorAll('[data-frame="inspector"] button')].some((b) => b.textContent.trim() === 'Apply redactions'))
    check('that button opens the apply form, with the marks to apply', await app.run(() => /1 mark on 1 page will be applied/.test(document.querySelector('[data-frame="inspector"]').textContent)))
    await shot('redact-apply-form')
    await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] button')].find((b) => b.textContent.trim() === 'Apply redactions').click())
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 0, tab)
    s = await state()
    check('applying removes the marks and ends the mode', s.marks === 0 && s.mode === 'view', JSON.stringify(s))

    // --- Mark text -----------------------------------------------------------------------------------------------------------------------------------
    await reset()
    await press('tool:redact-text')
    s = await state()
    check('Mark text arms the text tool in Redact mode', s.mode === 'redact' && s.tool === 'redact-text', JSON.stringify(s))
    const before = s.marks
    const selected = await app.run(() => {
      const span = [...document.querySelectorAll('[data-text-layer] span')].find((el) => el.children.length === 0 && /\S{4,}/.test(el.textContent) && el.getBoundingClientRect().width > 8)
      if (!span) return false
      const range = document.createRange()
      range.selectNodeContents(span)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      document.querySelector('[role="region"][aria-label^="Document "]').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
      return true
    })
    await app.sleep(700)
    s = await state()
    check('selecting text marks it for redaction', selected && s.marks === before + 1, JSON.stringify({ selected, before, ...s }))

    // --- The other ways in --------------------------------------------------------------------------------------------------------------------------
    await reset()
    await app.run((id) => window.__studio.commands.runCommand('redact.mark'), tab)
    await app.sleep(350)
    s = await state()
    check('"Redact text and images" from the palette arms Mark text, not a tool that does nothing', s.mode === 'redact' && s.tool === 'redact-text', JSON.stringify(s))
    await reset()
    await app.run(() => window.__studio.actions.launchTool('redact'))
    await app.sleep(350)
    s = await state()
    check('and so does opening the Redact tool from Home or the menu', s.mode === 'redact' && s.tool === 'redact-text', JSON.stringify(s))
    await reset()
  }
}
