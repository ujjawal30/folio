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

    // --- The toolbar: three ways to mark. Review and Apply are in the banner and the Review page ------------------------------------------------------
    await reset()
    const litNow = () => app.run(() => [...document.querySelectorAll('[data-frame="workbench"] [data-strip] button[aria-pressed="true"]')].map((b) => b.getAttribute('data-entry')).join())
    const panelTitle = () => app.run(() => document.querySelector('[data-frame="inspector"] h2')?.textContent.trim() ?? null)
    const panelHas = (text) => app.run((t) => document.querySelector('[data-frame="inspector"]')?.textContent.includes(t) ?? false, text)
    const hasInput = () => app.run(() => !!document.querySelector('[data-frame="inspector"] input[aria-label="Text to find"]'))
    const marksSection = () => app.run(() => !!document.querySelector('[data-frame="inspector"] section[aria-label="Marks"]'))
    const banner = () => app.run(() => document.querySelector('[data-frame="banners"]')?.textContent ?? '')
    const bannerButton = (text) => app.run((t) => { const b = [...document.querySelectorAll('[data-frame="banners"] button')].find((x) => x.textContent.trim() === t); if (!b) throw new Error('No ' + t); b.click() }, text)
    const dialogButton = (text) => app.run((t) => { const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.trim() === t); if (!b) throw new Error('No ' + t); b.click() }, text)
    check('the Protect toolbar has Mark text, Mark area and Find, and no Apply button', await app.run(() => ['tool:redact-text', 'tool:redact-area', 'command:redact.find'].every((k) => !!document.querySelector(`[data-entry="${k}"]`)) && !document.querySelector('[data-entry="command:redact.apply"]')))
    check('with nothing marked there is no banner', !/redaction mark/.test(await banner()))

    // --- One page of the panel at a time, and only its button lit; the marks list is not on the marking pages -------------------------------------------
    await press('tool:redact-area')
    let s = await state()
    check('Mark area arms the area tool in Redact mode and opens the Redact panel', s.mode === 'redact' && s.tool === 'redact-area' && s.left === 'redact', JSON.stringify(s))
    check('its page is titled Mark an area, has its info text, no Find box and no marks list, and only Mark area is lit', (await panelTitle()) === 'Mark an area' && (await panelHas('Drag a rectangle')) && !(await hasInput()) && !(await marksSection()) && (await litNow()) === 'tool:redact-area')
    const box = await pageBox()
    await app.drag(box.x + box.w * 0.2, box.y + box.h * 0.45, box.x + box.w * 0.6, box.y + box.h * 0.5)
    await app.sleep(500)
    s = await state()
    check('dragging on the page adds a redaction mark', s.marks === 1, JSON.stringify(s))
    check('and the banner says one mark is ready, with Review and Apply redactions', /1 redaction mark is ready/.test(await banner()) && /Review/.test(await banner()) && /Apply redactions/.test(await banner()))
    await shot('redact-marked')
    check('the fill swatches are in the panel and there is no options row', await app.run(() => document.querySelectorAll('[data-frame="inspector"] [role="group"][aria-label="Fill"] button').length >= 3 && !document.querySelector('[data-frame="tool-options"]')))
    await press('tool:redact-text')
    check('Mark text: the page changes (title, info text), and only Mark text is lit', (await panelTitle()) === 'Select text to mark' && (await panelHas('Select words or lines')) && !(await panelHas('Drag a rectangle')) && !(await marksSection()) && (await litNow()) === 'tool:redact-text')
    await press('command:redact.find')
    check('Find: the page has the Find box, no marking tool is armed, and only Find is lit', (await panelTitle()) === 'Find text to mark' && (await hasInput()) && !(await marksSection()) && (await litNow()) === 'command:redact.find' && (await state()).tool === 'select')

    // --- Review marks: from the banner. The banner is hidden there, and Apply is on the page ---------------------------------------------------------------
    await bannerButton('Review')
    await app.sleep(600)
    check('Review opens the Review marks page: the marks list, the info text and an Apply redactions button, with nothing lit', (await panelTitle()) === 'Review marks' && (await marksSection()) && (await panelHas('1 mark is ready')) && !(await hasInput()) && (await litNow()) === '' && (await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] button')].some((b) => b.textContent.trim() === 'Apply redactions'))))
    check('and the banner is hidden on that page', !/redaction mark/.test(await banner()))
    // The Review page sets the look of every mark at once: fill and overlay text.
    const markNow = () => app.run((id) => { const m = window.__studio.security.redactionMarks(id)[0]; return { color: (m.color ?? '').toUpperCase(), overlay: m.overlayText ?? '' } }, tab)
    // Start from black whatever an earlier scenario saved, so choosing red is a real change.
    await app.run(() => document.querySelector('[data-frame="inspector"] [role="group"][aria-label="Fill"] button[title="Black"]').click())
    await app.waitFor((id) => (window.__studio.security.redactionMarks(id)[0].color ?? '').toUpperCase() === '#000000', tab)
    await app.run(() => document.querySelector('[data-frame="inspector"] [role="group"][aria-label="Fill"] button[title="Red"]').click())
    await app.waitFor((id) => (window.__studio.security.redactionMarks(id)[0].color ?? '').toUpperCase() === '#E81123', tab)
    check('Review: choosing a fill colour changes every mark', (await markNow()).color === '#E81123')
    await app.run(() => { const el = document.querySelector('[data-frame="inspector"] input[aria-label="Overlay text"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'REMOVED'); el.dispatchEvent(new Event('input', { bubbles: true })) })
    await app.sleep(150)
    await app.run(() => document.querySelector('[data-frame="inspector"] input[aria-label="Overlay text"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    await app.waitFor((id) => window.__studio.security.redactionMarks(id)[0].overlayText === 'REMOVED', tab)
    check('and the overlay text typed there (Enter) goes onto every mark', (await markNow()).overlay === 'REMOVED')
    await app.run((id) => window.__studio.edits.undo(id), tab)
    await app.run((id) => window.__studio.edits.undo(id), tab)
    await app.waitFor((id) => (window.__studio.security.redactionMarks(id)[0].color ?? '').toUpperCase() === '#000000', tab)
    check('each of those is one undo step', true)
    await app.run(() => document.querySelector('[data-frame="inspector"] [role="group"][aria-label="Fill"] button[title="Black"]').click())
    await app.sleep(300)
    // Leave the saved settings as they were found, so later scenarios start clean.
    await app.run(() => { const el = document.querySelector('[data-frame="inspector"] input[aria-label="Overlay text"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await app.sleep(300)
    await shot('redact-review')

    // --- Putting it away: the same button, Esc, or closing the panel; each leaves nothing lit and no panel -------------------------------------------
    const closed = async (label) => {
      s = await state()
      check(label, s.tool === 'select' && s.mode === 'view' && s.left === null && (await litNow()) === '' && !(await app.run(() => !!document.querySelector('[data-frame="inspector"]'))), JSON.stringify({ s, lit: await litNow() }))
    }
    await app.run(() => document.querySelector('[data-frame="inspector"] button[aria-label="Close panel"], [data-frame="inspector"] button[aria-label^="Close "]').click())
    await app.sleep(300)
    await closed('closing the Review marks page closes the panel, and the banner is back')
    check('(the banner is back once the Review page is gone)', /1 redaction mark is ready/.test(await banner()))
    await press('command:redact.find')
    await press('command:redact.find')
    await closed('choosing Find again closes the panel and lights nothing')
    await press('tool:redact-area')
    await press('tool:redact-area')
    await closed('choosing Mark area again closes the panel and lights nothing (Find does not come on in its place)')
    await press('tool:redact-text')
    await app.run(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await app.sleep(300)
    await closed('Esc on Mark text does the same')
    await press('tool:redact-area')
    await app.run(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await app.sleep(300)
    await closed('and Esc on Mark area')

    // --- Removing marks, on the Review page -----------------------------------------------------------------------------------------------------------
    await bannerButton('Review')
    await app.sleep(500)
    await app.run(() => document.querySelector('[data-frame="inspector"] button[aria-label="Remove mark: Page 1"]').click())
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 0, tab)
    check('Remove takes the mark away, and the banner and Apply go with it', !/redaction mark/.test(await banner()) && (await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] button')].find((b) => b.textContent.trim() === 'Apply redactions').disabled === true)))
    await app.run((id) => window.__studio.edits.undo(id), tab)
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 1, tab)
    check('and Undo brings it back', true)
    await press('tool:redact-area')
    await app.sleep(300)
    const box2 = await pageBox()
    await app.drag(box2.x + box2.w * 0.2, box2.y + box2.h * 0.25, box2.x + box2.w * 0.5, box2.y + box2.h * 0.3)
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 2, tab)
    await bannerButton('Review')
    await app.sleep(500)
    await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] button')].find((b) => b.textContent.trim() === 'Remove all marks').click())
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 0, tab)
    check('Remove all marks clears them in one step', true)
    await app.run((id) => window.__studio.edits.undo(id), tab)
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 2, tab)
    check('and one Undo brings them all back', true)
    await app.run(() => document.querySelector('[data-frame="inspector"] button[aria-label="Remove mark: Page 1, mark 2"]').click())
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 1, tab)
    await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] [role="list"] button')].find((b) => /^Page 1/.test(b.textContent.trim())).click())
    await app.sleep(300)
    check('a row in the list goes to that mark and selects it', !!(await app.run((id) => window.__studio.markup.getState().docs[id].selectedId, tab)))

    // --- Applying: from the Review page, and from the banner; either way it asks once ----------------------------------------------------------------------------
    await app.run(() => [...document.querySelectorAll('[data-frame="inspector"] button')].find((b) => b.textContent.trim() === 'Apply redactions').click())
    await app.waitFor(() => !!document.querySelector('[data-frame="redact-apply"]'))
    check('Apply asks first, naming what will go', await app.run(() => /permanently removes what is under 1 mark on 1 page/i.test(document.querySelector('[data-frame="redact-apply"]').textContent)))
    await shot('redact-apply-sheet')
    await dialogButton('Cancel')
    await app.sleep(400)
    check('Cancel leaves the marks and closes the question', (await state()).marks === 1 && !(await app.run(() => !!document.querySelector('[data-frame="redact-apply"]'))))
    // From another mode the banner is the way in: Review goes to Protect and the Review page.
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, mode: 'view', tool: 'select', workbench: 'read' }), { tab })
    await app.sleep(300)
    check('in the Read mode the banner is there, with the panel closed', /1 redaction mark is ready/.test(await banner()) && (await state()).left === null)
    await bannerButton('Review')
    await app.sleep(600)
    check('Review takes you to Protect with the Review marks page open', (await panelTitle()) === 'Review marks' && (await app.run(() => document.querySelector('[data-frame="workbench"] [role="tab"][data-mode="protect"]').getAttribute('aria-selected'))) === 'true')
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, mode: 'view', tool: 'select' }), { tab })
    await app.sleep(300)
    await bannerButton('Apply redactions')
    await app.waitFor(() => !!document.querySelector('[data-frame="redact-apply"]'))
    await dialogButton('Apply redactions')
    await app.waitFor((id) => window.__studio.security.redactionMarks(id).length === 0, tab)
    await app.sleep(400)
    s = await state()
    check('applying removes the marks, ends the mode, closes the panel and the banner goes', s.marks === 0 && s.mode === 'view' && s.left === null && !/redaction mark/.test(await banner()), JSON.stringify(s))

    // --- Find from the palette or the menu: the Find page with the cursor in the box, no tool armed -------------------------------------------------------
    await reset()
    await app.run((id) => window.__studio.commands.runCommand('redact.find'), tab)
    await app.waitFor(() => document.activeElement?.getAttribute('aria-label') === 'Text to find')
    s = await state()
    check('Find opens the Redact panel with the cursor in its Find box and no marking tool armed', s.left === 'redact' && s.tool === 'select' && (await litNow()) === 'command:redact.find', JSON.stringify(s))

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
