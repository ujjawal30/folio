// Multi-tab behaviour: open several documents, switch, reorder, close. Every redesign phase must keep this passing.
export default {
  name: 'Tabs: open, switch, reorder, close',
  async run({ app, check, pdfs, shot }) {
    await app.run(async (paths) => {
      await window.__studio.actions.openPaths(paths)
    }, [pdfs.report, pdfs.invoice, pdfs.notes])
    await app.waitFor(() => window.__studio.workspace.getState().tabs.length === 4)

    const info = () =>
      app.run(() => {
        const s = window.__studio.workspace.getState()
        return {
          kinds: s.tabs.map((tab) => tab.kind),
          titles: s.tabs.map((tab) => tab.title),
          active: s.tabs.findIndex((tab) => tab.id === s.activeTabId),
          pages: s.tabs.map((tab) => s.documents[tab.id]?.pageCount ?? null),
          domTabs: [...document.querySelectorAll('[role="tab"]')].filter((tab) => !tab.closest('main')).length
        }
      })

    let now = await info()
    check('Home plus three documents are open, in the order opened', now.kinds.join() === 'home,document,document,document', JSON.stringify(now.kinds))
    check('the last opened document is active', now.active === 3, String(now.active))
    check('page counts are right (3, 2, 1)', now.pages.slice(1).join() === '3,2,1', now.pages.join())
    check('the tab strip shows one tab per tab', now.domTabs === 4, String(now.domTabs))

    await app.run(() => window.__studio.commands.runCommand('window.previousTab'))
    now = await info()
    check('Previous tab moves to the middle document', now.active === 2, String(now.active))
    await app.run(() => window.__studio.commands.runCommand('window.nextTab'))
    now = await info()
    check('Next tab returns to the last document', now.active === 3, String(now.active))
    await app.run(() => window.__studio.commands.runCommand('window.home'))
    now = await info()
    check('Home command shows the Home tab', now.active === 0, String(now.active))

    // Reorder: move the last tab in front of the first document.
    const before = (await info()).titles
    await app.run(() => {
      const s = window.__studio.workspace.getState()
      s.moveTab(s.tabs[3].id, s.tabs[1].id)
    })
    now = await info()
    check('moving a tab changes the order but keeps Home first', now.kinds[0] === 'home' && now.titles.join() !== before.join(), now.titles.join())

    // Closing a tab keeps the others and picks a neighbour.
    await app.run(() => {
      const s = window.__studio.workspace.getState()
      window.__studio.actions.closeTab(s.tabs[2].id)
    })
    now = await info()
    check('closing a document leaves three tabs', now.kinds.length === 3 && now.domTabs === 3, JSON.stringify(now))

    // Many tabs: the strip must cope (no exceptions, every tab still present in the strip).
    const countBefore = now.kinds.length
    for (let i = 0; i < 8; i++) {
      await app.run(() => window.__studio.commands.runCommand('create.blank'))
      await app.waitFor((expected) => window.__studio.workspace.getState().tabs.length === expected, countBefore + i + 1)
    }
    now = await info()
    check('eight more tabs open (a blank PDF each)', now.kinds.length === countBefore + 8, String(now.kinds.length))
    check('every tab is still in the tab strip', now.domTabs === now.kinds.length, `${now.domTabs} of ${now.kinds.length}`)
    await shot('tabs-many')
  }
}
