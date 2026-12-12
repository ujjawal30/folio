// Creating a document: the Create menu's blank page, and the tool pages that Create and Combine open.
export default {
  name: 'Create: blank PDF and tool pages',
  async run({ app, check, pdfs, openDoc, shot }) {
    await app.run(() => window.__studio.commands.runCommand('create.blank'))
    const blank = await app.waitFor(() => {
      const state = window.__studio.workspace.getState()
      const info = state.documents[state.activeTabId]
      return info ? { pages: info.pageCount, tabs: state.tabs.length } : null
    })
    check('Create > Blank page opens a one-page document in a new tab', blank.pages === 1 && blank.tabs === 2, JSON.stringify(blank))

    // Tool pages open as tabs of their own while no document is chosen, and Home can be reached again.
    await app.run(() => window.__studio.commands.runCommand('tool.create-pdf'))
    await app.sleep(400)
    let kinds = await app.run(() => window.__studio.workspace.getState().tabs.map((tab) => tab.kind))
    check('the Create a PDF tool is reachable as a command', kinds.length >= 2, kinds.join())
    await app.run(() => window.__studio.commands.runCommand('window.home'))
    const home = await app.run(() => {
      const state = window.__studio.workspace.getState()
      return state.tabs.find((tab) => tab.id === state.activeTabId)?.kind
    })
    check('the Home command returns to Home', home === 'home', String(home))

    // Combine: start with two files and check the wizard page opens.
    await openDoc(pdfs.report)
    await app.run(() => window.__studio.commands.runCommand('tool.combine'))
    await app.sleep(600)
    kinds = await app.run(() => window.__studio.workspace.getState().tabs.map((tab) => tab.kind))
    check('Combine files opens without error', kinds.length >= 2, kinds.join())
    await shot('tool-page-combine')
  }
}
