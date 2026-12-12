// The Edit panel as sections: what is selected, Font / Paragraph / Colour, a font list you can type in, labelled spacing, and
// Position and size that really moves the selection.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Edit panel: sections, font list, position and size',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'edit-layout.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const sections = () => app.run((s) => [...document.querySelectorAll(`${s} section[aria-label]`)].map((x) => x.getAttribute('aria-label')), dock)
    const centre = (selector) =>
      app.run((q) => {
        const r = document.querySelector(q).getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      }, selector)

    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', workbench: 'edit' }), { tab })
    await app.run((a) => window.__studio.actions.enterMode(a.tab, 'edit', 'edit-text'), { tab })
    await app.waitFor(() => document.querySelectorAll('[data-text-block]').length > 0)
    const block = await app.run(() => {
      const r = document.querySelector('[data-text-block]').getBoundingClientRect()
      return { x: r.left + 20, y: r.top + r.height / 2 }
    })
    await app.click(block.x, block.y)
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Font"]`), dock)
    await app.sleep(600)

    // --- Typing in a block -------------------------------------------------------------------------------------------------
    const names = await sections()
    check('typing shows the sections Font, Paragraph and Colour', ['Font', 'Paragraph', 'Color'].every((n) => names.includes(n)), names.join())
    check('and says what is being edited', await app.run((s) => /Editing text/.test(document.querySelector(`${s} [data-selection-header]`)?.textContent ?? ''), dock))
    const labelled = await app.run((s) => ['Line spacing', 'Space after paragraph', 'Character width'].every((t) => [...document.querySelectorAll(`${s} *`)].some((e) => e.children.length === 0 && e.textContent.trim() === t)), dock)
    check('the spacing boxes have visible labels', labelled)
    await shot('p3-typing')

    // The font list narrows as you type, shows each font in its own face, and picking one does not end the edit.
    const fontBox = await centre(`${dock} input[aria-label="Font"]`)
    await app.click(fontBox.x, fontBox.y)
    await app.run((s) => document.querySelector(`${s} input[aria-label="Font"]`).select(), dock)
    await app.type('georgia')
    await app.waitFor(() => document.querySelectorAll('[role="option"]').length > 0)
    const options = await app.run(() => [...document.querySelectorAll('[role="option"]')].map((o) => ({ text: o.textContent.trim(), face: getComputedStyle(o).fontFamily })))
    check('typing "georgia" narrows the list to Georgia fonts, drawn in their own face', options.length >= 1 && options.every((o) => /georgia/i.test(o.text)) && /Georgia/.test(options[0].face), JSON.stringify(options.slice(0, 3)))
    await shot('p3-font-list')
    const pick = await app.run(() => {
      const o = [...document.querySelectorAll('[role="option"]')].find((x) => x.textContent.trim() === 'Georgia')
      const r = o.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await app.click(pick.x, pick.y)
    await app.sleep(600)
    check('picking Georgia keeps the edit going and shows Georgia in the box', await app.run((s) => !!window.__studio.textedit.useTextEdit.getState().session && document.querySelector(`${s} input[aria-label="Font"]`).value === 'Georgia', dock))

    // Alignment is a row of toggles, one pressed.
    await app.run((s) => document.querySelector(`${s} button[aria-label="Align center"]`).click(), dock)
    await app.sleep(300)
    const pressed = await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Alignment"] button`)].map((b) => `${b.getAttribute('aria-label')}:${b.getAttribute('aria-pressed')}`), dock)
    check('Align center is the pressed alignment', pressed.join() === 'Align left:false,Align center:true,Align right:false,Justify:false', pressed.join())
    await app.run(() => window.__studio.textedit.commitText())
    await app.waitFor(() => !window.__studio.textedit.useTextEdit.getState().session && !window.__studio.textedit.useTextEdit.getState().busy)
    await app.sleep(500)

    // --- A block selected as a whole: Position and size -------------------------------------------------------------------
    const before = await app.run(async (a) => {
      const id = window.__studio.workspace.getState().documents[a.tab].engineId
      const blocks = await window.__studio.engine.getTextBlocks(id, 0)
      const first = blocks[0]
      window.__studio.objectedit.selectItems(a.tab, 0, [], [first])
      return { x: first.x, y: first.y, width: first.width, text: first.text }
    }, { tab })
    await app.waitFor((s) => !!document.querySelector(`${s} input[aria-label="Left"]`), dock)
    await app.sleep(300)
    const hdr = await app.run((s) => document.querySelector(`${s} [data-selection-header]`)?.textContent ?? '', dock)
    check('a selected block is named, with its size and page', /Text block/.test(hdr) && /page 1/.test(hdr), hdr)
    check('Height is shown but not editable for text', await app.run((s) => document.querySelector(`${s} input[aria-label="Height"]`)?.disabled === true, dock))
    await shot('p3-block')
    const depth = () => app.run((id) => window.__studio.markup.getState().docs[id]?.undo.length ?? 0, tab)
    const stepsBefore = await depth()
    const left = await centre(`${dock} input[aria-label="Left"]`)
    await app.click(left.x, left.y)
    await app.run((s) => document.querySelector(`${s} input[aria-label="Left"]`).select(), dock)
    const unit = await app.run(() => window.__studio.preferencesStore.useSettings.getState().settings.units)
    const perUnit = { in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pt: 1 }[unit]
    const wanted = Math.round(((before.x + 36) / perUnit) * 100) / 100
    await app.type(String(wanted))
    const header = await centre(`${dock} [data-selection-header]`)
    await app.click(header.x, header.y)
    await app.sleep(1500)
    const after = await app.run(async (a) => {
      const id = window.__studio.workspace.getState().documents[a.tab].engineId
      const blocks = await window.__studio.engine.getTextBlocks(id, 0)
      return { x: blocks[0].x, text: blocks[0].text }
    }, { tab })
    check('typing a new Left moves the block there (about 36 pt to the right) and keeps its text', Math.abs(after.x - (before.x + 36)) < 2 && after.text === before.text, JSON.stringify({ before, after, wanted, unit }))
    check('and it is one undo step', (await depth()) === stepsBefore + 1, String(stepsBefore) + ' -> ' + (await depth()))

    // --- A shape selected: Transform and Arrange, with words on the buttons -------------------------------------------------
    await app.run(async (a) => {
      const id = window.__studio.workspace.getState().documents[a.tab].engineId
      const found = await window.__studio.engine.getPageObjects(id, 0)
      const biggest = [...found].sort((p, q) => q.width * q.height - p.width * p.height)[0]
      window.__studio.objectedit.selectItems(a.tab, 0, [biggest], [])
    }, { tab })
    await app.waitFor((s) => !!document.querySelector(`${s} [role="group"][aria-label="Transform"]`), dock)
    await app.sleep(300)
    const shape = await app.run((s) => ({
      header: document.querySelector(`${s} [data-selection-header]`)?.textContent ?? '',
      sections: [...document.querySelectorAll(`${s} section[aria-label]`)].map((x) => x.getAttribute('aria-label')),
      words: [...document.querySelectorAll(`${s} [role="group"][aria-label="Transform"] button, ${s} [role="group"][aria-label="Objects"] button`)].map((x) => x.textContent.trim()),
      height: document.querySelector(`${s} input[aria-label="Height"]`)?.disabled
    }), dock)
    check('a shape is named and its Height can be edited', /Shape/.test(shape.header) && shape.height === false, JSON.stringify(shape))
    check('Transform and Arrange are sections whose buttons say what they do', shape.sections.includes('Transform') && shape.sections.includes('Objects') && ['Flip vertical', 'Flip horizontal', 'Rotate left', 'Rotate right', 'Delete'].every((w) => shape.words.includes(w)), JSON.stringify(shape))
    await shot('p3-shape')

    // --- Arrange: Replace image and Delete share a row; Order opens like Align and size, one icon button per choice ---------------
    const rowOf = await app.run((q) => {
      const find = (t) => [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === t)
      const top = (t) => Math.round(find(t)?.getBoundingClientRect().top ?? -1)
      return { replace: top('Replace image'), del: top('Delete'), order: top('Stacking order'), orderIsMenu: find('Stacking order')?.getAttribute('aria-haspopup') }
    }, dock)
    check('Replace image and Delete are on one row', rowOf.replace > 0 && Math.abs(rowOf.replace - rowOf.del) <= 2, JSON.stringify(rowOf))
    check('Order is a disclosure like Align and size (not a pop-up menu), closed at first', rowOf.order > rowOf.del && !rowOf.orderIsMenu, JSON.stringify(rowOf))
    const orderState = () => app.run((q) => {
      const b = [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === 'Stacking order')
      const box = document.querySelector(`${q} #edit-order`)
      return { expanded: b?.getAttribute('aria-expanded'), pressed: b?.getAttribute('aria-pressed'), choices: box ? [...box.querySelectorAll('button')].map((x) => ({ name: x.textContent.trim(), icon: !!x.querySelector('svg') })) : null }
    }, dock)
    check('before it is opened it shows no choices', (await orderState()).expanded === 'false' && (await orderState()).choices === null)
    await app.run((q) => [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === 'Stacking order').click(), dock)
    await app.sleep(300)
    const orderOpen = await orderState()
    check('opened, it is marked open and pressed and lists the four choices, each with an icon', orderOpen.expanded === 'true' && orderOpen.pressed === 'true' && orderOpen.choices?.map((c) => c.name).join() === 'Bring to front,Bring forward,Send backward,Send to back' && orderOpen.choices.every((c) => c.icon), JSON.stringify(orderOpen))
    await shot('p3-order-open')
    const stepsOrder = await depth()
    await app.run((q) => [...document.querySelectorAll(`${q} #edit-order button`)].find((x) => x.textContent.trim() === 'Send to back').click(), dock)
    await app.waitFor(async (a2) => (window.__studio.markup.getState().docs[a2.id]?.undo.length ?? 0) > a2.before, { id: tab, before: stepsOrder })
    check('a choice is one undo step', (await depth()) === stepsOrder + 1, String(stepsOrder) + ' -> ' + (await depth()))
    // The change reselects the shape; select it again for the next part.
    await app.run(async (a2) => {
      const id = window.__studio.workspace.getState().documents[a2.tab].engineId
      const found = await window.__studio.engine.getPageObjects(id, 0)
      const biggest = [...found].sort((p, q) => q.width * q.height - p.width * p.height)[0]
      window.__studio.objectedit.selectItems(a2.tab, 0, [biggest], [])
    }, { tab })
    await app.sleep(500)

    // --- Align and size is a disclosure: it says whether it is open, and the grid it opens sits right under it -------------------
    const disclosure = (s) => app.run((q) => {
      const b = [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === 'Align and size')
      return b ? { expanded: b.getAttribute('aria-expanded'), pressed: b.getAttribute('aria-pressed'), disabled: b.disabled, hint: /Select two or more objects/.test(document.querySelector(q).textContent), grid: !!document.querySelector(`${q} #edit-align-grid [role="group"][aria-label="Align and size the selected items"]`) } : null
    }, s)
    const one = await disclosure(dock)
    check('with one object, Align and size is off and says why', one && one.disabled && one.expanded === 'false' && one.hint && !one.grid, JSON.stringify(one))
    await app.run(async (a) => {
      const id = window.__studio.workspace.getState().documents[a.tab].engineId
      const found = await window.__studio.engine.getPageObjects(id, 0)
      const two = [...found].sort((p, q) => q.width * q.height - p.width * p.height).slice(0, 2)
      window.__studio.objectedit.selectItems(a.tab, 0, two, [])
    }, { tab })
    await app.waitFor((q) => { const b = [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === 'Align and size'); return !!b && !b.disabled }, dock)
    const closed = await disclosure(dock)
    check('with two objects it can be opened, and shows that it is closed', closed && !closed.disabled && closed.expanded === 'false' && closed.pressed === 'false' && !closed.grid, JSON.stringify(closed))
    await app.run((q) => [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === 'Align and size').click(), dock)
    await app.sleep(300)
    const opened = await disclosure(dock)
    check('opening it marks the button open and pressed, and the grid appears under it', opened.expanded === 'true' && opened.pressed === 'true' && opened.grid, JSON.stringify(opened))
    await shot('p3-align-open')
    await app.run((q) => [...document.querySelectorAll(`${q} button`)].find((x) => x.textContent.trim() === 'Align and size').click(), dock)
    await app.sleep(300)
    check('and closing it takes the grid away', !(await disclosure(dock)).grid)
  }
}
