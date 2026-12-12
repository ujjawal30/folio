// The document frame (phase R2): status bar, Navigator, banners, tool dock, read mode, gutters.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Document frame: status bar, Navigator, banners, dock, read mode',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const copy = (name, source) => {
      const target = join(work, name)
      copyFileSync(source, target)
      return target
    }


    const tabId = await openDoc(copy('frame-report.pdf', pdfs.report))
    const view = () =>
      app.run((id) => {
        const v = window.__studio.workspace.getState().views[id]
        return { page: v.currentPage, zoom: v.effectiveZoom, zoomMode: v.zoomMode, layout: v.pageLayout, panel: v.rightPanel, left: v.leftPanel, readMode: v.readMode, search: { current: v.search.current, count: v.search.matches.length } }
      }, tabId)
    const clickButton = (label) => app.run((text) => document.querySelector(`button[aria-label="${text}"]`).click(), label)
    // The Navigator's own tabs (the workbench bar has a mode tab named Pages too).
    const navButton = (label) => app.run((text) => document.querySelector(`[aria-label="Navigator"] button[aria-label="${text}"]`).click(), label)
    const menuChoose = (text) => app.run((label) => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.trim().startsWith(label)).click(), text)
    // Every open tab stays mounted, so look only inside the tab that is showing.
    const visible = '[data-frame-layer]:not([aria-hidden="true"])'
    const exists = (selector) => app.run((s) => !!document.querySelector(s), selector)
    const bannersText = () => app.run((s) => document.querySelector(`${s} [data-frame="banners"]`)?.textContent ?? null, visible)

    // --- Status bar ---------------------------------------------------------------------------------------------------
    const bar = await app.run(() => {
      const element = document.querySelector('[data-frame="status-bar"]')
      return element ? { text: element.textContent, page: element.querySelector('input[aria-label="Page number"]')?.value } : null
    })
    check('the status bar shows the page, the page count and the page size', !!bar && bar.page === '1' && /of 3/.test(bar.text) && /8\.50 × 11\.00 in/.test(bar.text), JSON.stringify(bar))
    check('the right rail and the old size badge are gone', !(await exists('[aria-label="Panels and page navigation"]')))

    await app.run(() => {
      const input = document.querySelector('input[aria-label="Page number"]')
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      set.call(input, '3')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].currentPage === 2, tabId)
    check('typing a page number in the status bar goes to that page', true)
    await clickButton('Previous page')
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].currentPage === 1, tabId)
    check('Previous page steps back one', true)

    await clickButton('Zoom out')
    const zoomedOut = await view()
    await clickButton('Zoom in')
    await clickButton('Zoom in')
    const zoomedIn = await view()
    check('the zoom buttons change the zoom', zoomedIn.zoom > zoomedOut.zoom, `${zoomedOut.zoom} -> ${zoomedIn.zoom}`)
    await clickButton('Zoom level')
    await menuChoose('Fit width')
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].zoomMode === 'fit-width', tabId)
    check('the zoom menu offers the fit modes', true)
    await clickButton('Page layout')
    await menuChoose('Two pages')
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].pageLayout === 'two', tabId)
    check('the layout menu switches to two pages', (await app.run(() => document.querySelector('button[aria-label="Page layout"]').textContent)) === 'Two pages')
    await clickButton('Page layout')
    await menuChoose('Single page')
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].pageLayout === 'single', tabId)

    // --- Pages gutter and reading surface ------------------------------------------------------------------------------
    await app.sleep(300)
    const gutter = await app.run(() => {
      const scroller = document.querySelector('[role="region"][aria-label^="Document"]')
      const page = scroller.querySelector('canvas')
      return Math.round(page.getBoundingClientRect().left - scroller.getBoundingClientRect().left)
    })
    check('pages sit 24 px in from the edge at fit-to-width', Math.abs(gutter - 24) <= 1, String(gutter))

    // --- Navigator -------------------------------------------------------------------------------------------------------------
    const rail = await app.run(() => [...document.querySelectorAll('[aria-label="Navigator"] button')].map((button) => button.getAttribute('aria-label')))
    check('the Navigator rail offers Pages, Bookmarks, Comments and Search results (no Fields or Signatures yet)', rail.join() === 'Pages,Bookmarks,Comments,Search results', rail.join())
    check('the Navigator panel starts folded away', !(await exists('[data-frame="navigator-panel"]')))
    await clickButton('Zoom level')
    await menuChoose('Fit width')
    await app.sleep(400)
    const closed = await view()
    await navButton('Pages')
    await app.waitFor(() => !!document.querySelector('[data-frame="navigator-panel"]'))
    await app.sleep(500)
    const opened = await view()
    const panelWidth = await app.run(() => Math.round(document.querySelector('[data-frame="navigator-panel"]').getBoundingClientRect().width))
    check('Pages opens in the Navigator, about 300 px wide', opened.panel === 'pages' && Math.abs(panelWidth - 300) <= 2, JSON.stringify({ panel: opened.panel, panelWidth }))
    check('with the panel open, fit-to-width makes the pages smaller to fit what is left', opened.zoom < closed.zoom, `${closed.zoom} -> ${opened.zoom}`)
    await shot('frame-pages')

    await app.run(() => document.querySelector('[role="separator"][aria-label="Resize the Navigator"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
    const widened = await app.run(() => Number(document.querySelector('[role="separator"][aria-label="Resize the Navigator"]').getAttribute('aria-valuenow')))
    check('the resize handle widens the panel with the arrow keys, and remembers it', widened === 316 && (await app.run(() => localStorage.getItem('folio.navigator-width'))) === '316', String(widened))
    await navButton('Pages')
    await app.waitFor(() => !document.querySelector('[data-frame="navigator-panel"]'))
    check('choosing the same tab again folds the panel away, the rail stays', await exists('[aria-label="Navigator"]'))

    // Search results.
    await app.run((id) => window.__studio.actions.runSearch(id, 'Quarterly', false), tabId)
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].search.matches.length >= 3, tabId)
    await navButton('Search results')
    await app.waitFor(() => !!document.querySelector('[role="listbox"][aria-label*="matches for"]'))
    const rows = await app.run(() => document.querySelectorAll('[role="listbox"][aria-label*="matches for"] [role="option"]').length)
    check('the Search results tab lists every match', rows === (await view()).search.count, String(rows))
    await app.run(() => document.querySelectorAll('[role="listbox"][aria-label*="matches for"] [role="option"]')[1].click())
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].search.current === 1, tabId)
    check('clicking a result makes it the current match', true)
    await shot('frame-search')
    await app.run((id) => {
      window.__studio.actions.closeSearch(id)
      window.__studio.workspace.getState().patchView(id, { rightPanel: null })
    }, tabId)

    // --- Tool panel dock ----------------------------------------------------------------------------------------------------------
    check('the dock on the right is absent while no tool panel is open', !(await exists('[data-frame="inspector"]')))
    await app.run(() => window.__studio.actions.launchTool('edit'))
    await app.waitFor(() => !!document.querySelector('[data-frame="inspector"]'))
    const dock = await app.run(() => ({ width: Math.round(document.querySelector('[data-frame="inspector"]').getBoundingClientRect().width), title: document.querySelector('[data-frame="inspector"] section[aria-label]')?.getAttribute('aria-label') }))
    check('opening Edit puts its panel in the dock, about 320 px wide', dock.title === 'Edit' && Math.abs(dock.width - 320) <= 2, JSON.stringify(dock))
    await app.run(() => document.querySelector('[role="separator"][aria-label="Resize side panel"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    const dockWider = await app.run(() => Math.round(document.querySelector('[data-frame="inspector"]').getBoundingClientRect().width))
    check('the dock widens with the arrow keys', dockWider === dock.width + 16, String(dockWider))
    await shot('frame-dock')
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: null }), tabId)
    await app.waitFor(() => !document.querySelector('[data-frame="inspector"]'))
    check('closing the panel removes the dock', true)

    // --- Read mode ----------------------------------------------------------------------------------------------------------------------
    await app.run(() => window.__studio.commands.runCommand('view.readMode'))
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].readMode === true, tabId)
    const hidden = await app.run(() => ({ status: !!document.querySelector('[data-frame="status-bar"]'), nav: !!document.querySelector('[data-frame="navigator"]') }))
    check('read mode hides the status bar and the Navigator', !hidden.status && !hidden.nav, JSON.stringify(hidden))
    await app.run(() => window.__studio.commands.runCommand('view.readMode'))
    await app.waitFor(() => !!document.querySelector('[data-frame="status-bar"]'))
    check('leaving read mode brings them back', true)

    // --- Banners ---------------------------------------------------------------------------------------------------------------------------
    check('a plain document has no banners', (await bannersText()) === null)
    const formId = await openDoc(copy('frame-form.pdf', pdfs.form))
    await app.waitFor((s) => !!document.querySelector(`${s} [data-frame="banners"]`), visible, { timeout: 20000 })
    const formBanner = await bannersText()
    check('a fillable form shows a banner that says so', /fillable fields/.test(formBanner), formBanner)
    void formId

    const secretId = await openDoc(copy('frame-secret.pdf', pdfs.secret))
    await app.run(async (id) => {
      const s = window.__studio
      const found = await s.redaction.findTargets(id, { kind: 'text', text: 'SECRET-4417', matchCase: true }, () => {}, () => false)
      await s.redaction.markTargets(id, found.targets)
      await s.security.applyRedactionsTab(id)
    }, secretId)
    await app.waitFor((s) => /Saving creates a copy/.test(document.querySelector(`${s} [data-frame="banners"]`)?.textContent ?? ''), visible, { timeout: 20000 })
    check('after redaction a banner says the next save makes a copy', true)
    await shot('frame-banner')
  }
}
