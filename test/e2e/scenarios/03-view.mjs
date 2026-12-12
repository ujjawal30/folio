// View commands: zoom, fit modes, page layout, rotate view, page navigation. These move to the status bar in the redesign.
export default {
  name: 'View: zoom, fit, layout, rotate, go to page',
  async run({ app, check, pdfs, shot, openDoc }) {
    await openDoc(pdfs.report)

    const view = () =>
      app.run(() => {
        const s = window.__studio.workspace.getState()
        const v = s.views[s.activeTabId]
        return { zoom: v.zoom, zoomMode: v.zoomMode, pageLayout: v.pageLayout, rotation: v.viewRotation, page: v.currentPage, readMode: v.readMode }
      })
    const run = (id) => app.run((command) => window.__studio.commands.runCommand(command), id)

    await run('view.actualSize')
    let v = await view()
    check('Actual size sets zoom to 100%', v.zoom === 1, JSON.stringify(v))
    const base = v.zoom
    await run('view.zoomIn')
    v = await view()
    check('Zoom in raises the zoom', v.zoom > base, JSON.stringify(v))
    await run('view.zoomOut')
    await run('view.zoomOut')
    v = await view()
    check('Zoom out lowers it again', v.zoom < base, JSON.stringify(v))
    for (const [id, mode] of [['view.fitWidth', 'fit-width'], ['view.fitPage', 'fit-page'], ['view.fitHeight', 'fit-height'], ['view.fitContent', 'fit-content']]) {
      await run(id)
      v = await view()
      check(`${id} sets the zoom mode to ${mode}`, v.zoomMode === mode, v.zoomMode)
    }
    await run('view.twoPage')
    v = await view()
    check('Two-page view sets the layout', v.pageLayout === 'two', v.pageLayout)
    await run('view.singlePage')
    v = await view()
    check('Single-page view sets it back', v.pageLayout === 'single', v.pageLayout)
    await run('view.rotateView')
    v = await view()
    check('Rotate view turns the view a quarter', v.rotation === 90, String(v.rotation))
    await run('view.rotateViewBack')
    v = await view()
    check('Rotate counter-clockwise returns it', v.rotation === 0, String(v.rotation))

    await app.run(() => {
      const s = window.__studio.workspace.getState()
      s.scrollToPage(s.activeTabId, 2)
    })
    await app.sleep(300)
    v = await view()
    check('Going to page 3 sets the current page', v.page === 2, String(v.page))

    await run('view.readMode')
    v = await view()
    check('Read mode turns on', v.readMode === true)
    await run('view.readMode')
    v = await view()
    check('Read mode turns off', v.readMode === false)

    await run('view.fitWidth')
    await shot('document')

    // The left tool panel opened on a document.
    await app.run(() => window.__studio.actions.launchTool('edit'))
    await app.sleep(500)
    await shot('document-edit-panel')
  }
}
