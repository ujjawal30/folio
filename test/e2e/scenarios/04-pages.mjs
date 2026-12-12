// Page operations on an open document: rotate, insert blank, delete, undo. Commands and store functions only,
// so this passes whatever the toolbar around them looks like.
export default {
  name: 'Pages: rotate, insert, delete, undo',
  async run({ app, check, pdfs, openDoc }) {
    const tabId = await openDoc(pdfs.report)
    const pages = () =>
      app.run((id) => {
        const info = window.__studio.workspace.getState().documents[id]
        return { count: info.pageCount, first: [Math.round(info.pages[0].width), Math.round(info.pages[0].height)] }
      }, tabId)

    let now = await pages()
    check('the report opens with 3 portrait pages', now.count === 3 && now.first[0] < now.first[1], JSON.stringify(now))

    await app.run((id) => window.__studio.pages.rotatePages(id, [0], 1), tabId)
    now = await pages()
    check('rotating page 1 makes it landscape', now.first[0] > now.first[1], JSON.stringify(now))

    await app.run((id) => window.__studio.pages.insertBlankPages(id, 0), tabId)
    now = await pages()
    check('inserting a blank page after page 1 gives 4 pages', now.count === 4, JSON.stringify(now))

    await app.run((id) => window.__studio.pages.deletePages(id, [1]), tabId)
    now = await pages()
    check('deleting the blank page gives 3 again', now.count === 3, JSON.stringify(now))

    // The same operations through commands, which is what menus and toolbars call.
    await app.run((id) => {
      window.__studio.workspace.getState().patchView(id, { currentPage: 2 })
      window.__studio.commands.runCommand('pages.insertBlank')
    }, tabId)
    await app.waitFor((id) => window.__studio.workspace.getState().documents[id].pageCount === 4, tabId)
    check('the Insert blank page command adds a page', true)

    await app.run((id) => window.__studio.edits.undo(id), tabId)
    await app.waitFor((id) => window.__studio.workspace.getState().documents[id].pageCount === 3, tabId)
    check('Undo takes the inserted page away', true)
  }
}
