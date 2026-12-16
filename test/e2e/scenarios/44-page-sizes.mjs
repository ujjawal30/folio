// Page sizes for new documents: the standard list, orientation and a custom size, driven through the Create a PDF page,
// plus the engine's picture-to-PDF sizes.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const layer = '[data-frame-layer]:not([aria-hidden="true"])'

export default {
  name: 'Page sizes: standard list, orientation, custom size',
  async run({ app, check, work, openDoc, shot }) {
    const open = async (toolId) => {
      await app.run((id) => window.__studio.actions.launchTool(id), toolId)
      await app.waitFor(() => window.__studio.workspace.getState().tabs.find((t) => t.id === window.__studio.workspace.getState().activeTabId)?.kind === 'toolpage')
      await app.waitFor((l) => !!document.querySelector(`${l} [data-frame="task-page"]`), layer, { timeout: 20000 })
      await app.sleep(150)
    }
    const clickTab = (label) => app.run((a) => [...document.querySelectorAll(`${a.scope} [role="tab"]`)].find((t) => t.textContent.trim() === a.label).click(), { label, scope: layer })
    const clickButton = (text) =>
      app.run((a) => {
        const button = [...document.querySelectorAll(`${a.scope} button`)].find((b) => b.textContent.trim() === a.text && !b.disabled)
        if (!button) throw new Error(`No enabled button "${a.text}"`)
        button.click()
      }, { text, scope: layer })
    const createState = (text) => app.run((a) => { const b = [...document.querySelectorAll(`${a.scope} button`)].find((x) => x.textContent.trim() === a.text); return b ? (b.disabled ? 'disabled' : 'enabled') : 'missing' }, { text, scope: layer })
    // A native <select> inside a labelled field: set its value the way a person's choice would, so React sees a change.
    const choose = (label, value) =>
      app.run((a) => {
        const field = [...document.querySelectorAll(`${a.scope} label`)].find((l) => l.textContent.trim().startsWith(a.label))
        const select = field && document.getElementById(field.htmlFor)
        if (!select) throw new Error(`No menu "${a.label}"`)
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
        setter.call(select, a.value)
        select.dispatchEvent(new Event('change', { bubbles: true }))
      }, { label, value, scope: layer })
    const typeInto = (label, text) =>
      app.run((a) => {
        const field = [...document.querySelectorAll(`${a.scope} label`)].find((l) => l.textContent.trim() === a.label)
        const input = field && document.getElementById(field.htmlFor)
        if (!input) throw new Error(`No box "${a.label}"`)
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        setter.call(input, a.text)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }, { label, text, scope: layer })
    const readBox = (label) => app.run((a) => { const field = [...document.querySelectorAll(`${a.scope} label`)].find((l) => l.textContent.trim() === a.label); return field ? document.getElementById(field.htmlFor).value : null }, { label, scope: layer })
    const optionValues = () =>
      app.run((s) => {
        const field = [...document.querySelectorAll(`${s} label`)].find((l) => l.textContent.trim().startsWith('Page size'))
        return [...document.getElementById(field.htmlFor).options].map((o) => o.value)
      }, layer)
    const pageSize = () =>
      app.run(() => {
        const s = window.__studio.workspace.getState()
        const page = s.documents[s.activeTabId]?.pages?.[0]
        return page ? [Math.round(page.width * 100) / 100, Math.round(page.height * 100) / 100] : null
      })
    const makeBlank = async () => {
      await clickButton('Create')
      await app.waitFor(() => { const s = window.__studio.workspace.getState(); return s.documents[s.activeTabId]?.pageCount === 1 })
      const size = await pageSize()
      await app.run(() => { const s = window.__studio.workspace.getState(); window.__studio.actions.closeTab(s.activeTabId) })
      return size
    }
    const sameSize = (a, b) => !!a && Math.abs(a[0] - b[0]) < 0.6 && Math.abs(a[1] - b[1]) < 0.6

    await open('create-pdf')
    await clickTab('Blank page')
    await app.sleep(200)

    const options = await optionValues()
    check('the list has US sizes (Letter, Legal, Tabloid)', ['letter', 'legal', 'tabloid'].every((id) => options.includes(id)), options.join())
    check('the list has ISO A0 to A8 and B0 to B6', ['a0', 'a3', 'a4', 'a5', 'a8', 'b0', 'b5', 'b6'].every((id) => options.includes(id)), options.join())
    check('the list has a Custom size choice', options.includes('custom'))
    await shot('page-size-menu')

    // Letter is still the default.
    check('a blank page is US Letter by default', sameSize(await (async () => makeBlank())(), [612, 792]))

    await open('create-pdf')
    await clickTab('Blank page')
    await app.sleep(200)
    await choose('Page size', 'a3')
    await app.sleep(150)
    check('A3 makes a 841.89 x 1190.55 pt page', sameSize(await makeBlank(), [841.89, 1190.55]))

    await open('create-pdf')
    await clickTab('Blank page')
    await app.sleep(200)
    await choose('Page size', 'legal')
    await app.sleep(100)
    await choose('Orientation', 'landscape')
    await app.sleep(150)
    check('Legal in landscape makes a 1008 x 612 pt page', sameSize(await makeBlank(), [1008, 612]))

    await open('create-pdf')
    await clickTab('Blank page')
    await app.sleep(200)
    await choose('Page size', 'a5')
    await app.sleep(150)
    check('A5 makes a 419.53 x 595.28 pt page', sameSize(await makeBlank(), [419.53, 595.28]))

    // Custom: starts from the size that was showing, converts when the unit changes, refuses nonsense.
    await open('create-pdf')
    await clickTab('Blank page')
    await app.sleep(200)
    await choose('Page size', 'a4')
    await app.sleep(100)
    await choose('Page size', 'custom')
    await app.sleep(200)
    check('Custom starts from the A4 that was showing (8.2677 x 11.6929 in)', (await readBox('Width')) === '8.2677' && (await readBox('Height')) === '11.6929', `${await readBox('Width')} x ${await readBox('Height')}`)
    await choose('Unit', 'mm')
    await app.sleep(150)
    check('changing the unit keeps the same page (210 x 297 mm)', (await readBox('Width')) === '210' && (await readBox('Height')) === '297', `${await readBox('Width')} x ${await readBox('Height')}`)
    await shot('page-size-custom')

    await typeInto('Width', '0')
    await app.sleep(150)
    check('a width of 0 is refused: Create is disabled and the problem is named', (await createState('Create')) === 'disabled' && /Width must be between/.test(await app.run((s) => document.querySelector(`${s} [data-frame="task-page"]`).textContent, layer)))
    await typeInto('Width', 'wide')
    await app.sleep(150)
    check('text in the width is refused', (await createState('Create')) === 'disabled')

    await choose('Unit', 'in')
    await typeInto('Width', '5')
    await typeInto('Height', '7')
    await app.sleep(150)
    check('Create is enabled again for a good size', (await createState('Create')) === 'enabled')
    check('a custom 5 x 7 in size makes a 360 x 504 pt page', sameSize(await makeBlank(), [360, 504]))

    // The engine's picture-to-PDF: a chosen size turns to fit each picture; "image" uses the picture's size.
    const made = await app.run(async () => {
      const jpeg = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='), (c) => c.charCodeAt(0))
      const tall = { data: jpeg.buffer.slice(0), width: 600, height: 800, dpi: 100 }
      const wide = { data: jpeg.buffer.slice(0), width: 800, height: 600, dpi: 100 }
      const out = {}
      for (const [name, images, pageSize] of [
        ['a3', [tall, wide], { width: 841.89, height: 1190.55 }],
        ['custom', [tall], { width: 360, height: 504 }],
        ['landscapeChoice', [tall], { width: 504, height: 360 }],
        ['image', [tall], 'image']
      ]) {
        const bytes = await window.__studio.engine.imagesToPdf(images, { pageSize })
        let binary = ''
        for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
        out[name] = btoa(binary)
      }
      return out
    })
    const pagesOf = async (name) => {
      const file = join(work, `pictures-${name}.pdf`)
      writeFileSync(file, Buffer.from(made[name], 'base64'))
      const tab = await openDoc(file)
      const pages = await app.run((id) => window.__studio.workspace.getState().documents[id].pages.map((page) => [Math.round(page.width * 100) / 100, Math.round(page.height * 100) / 100]), tab)
      await app.run((id) => window.__studio.actions.closeTab(id), tab)
      return pages
    }
    const sizes = { a3: await pagesOf('a3'), custom: await pagesOf('custom'), landscapeChoice: await pagesOf('landscapeChoice'), image: await pagesOf('image') }
    check('pictures on A3: tall stays tall, wide turns the page', sameSize(sizes.a3[0], [841.89, 1190.55]) && sameSize(sizes.a3[1], [1190.55, 841.89]), JSON.stringify(sizes.a3))
    check('pictures on a custom 5 x 7 in page', sameSize(sizes.custom[0], [360, 504]), JSON.stringify(sizes.custom))
    check('a landscape choice still turns to a tall picture', sameSize(sizes.landscapeChoice[0], [360, 504]), JSON.stringify(sizes.landscapeChoice))
    check('"image" gives the picture its own size (6 x 8 in)', sameSize(sizes.image[0], [432, 576]), JSON.stringify(sizes.image))
  }
}
