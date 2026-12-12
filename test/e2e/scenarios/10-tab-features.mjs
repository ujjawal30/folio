// Tab features added in phase R1: pinned tabs, close others / to the right, reopen closed, duplicate, keyboard
// shortcuts and session restore (store level); the tab strip itself (dirty marker, overflow, all-tabs
// list, context menu, middle-click) is checked in the DOM.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Tab features: pin, close others, reopen, duplicate, shortcuts, session, strip',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    // Copies, so tabs have distinct paths and nothing here can touch the shared test files.
    const files = ['one', 'two', 'three', 'four'].map((name, index) => {
      const target = join(work, `tabs-${name}.pdf`)
      copyFileSync([pdfs.report, pdfs.invoice, pdfs.notes, pdfs.report][index], target)
      return target
    })
    const ids = []
    for (const file of files) ids.push(await openDoc(file))

    const strip = () =>
      app.run(() => {
        const s = window.__studio.workspace.getState()
        return { ids: s.tabs.map((tab) => tab.id), pinned: s.tabs.map((tab) => !!tab.pinned), active: s.activeTabId, titles: s.tabs.map((tab) => tab.title), closed: s.closedTabs.length }
      })

    let now = await strip()
    check('home plus four documents are open', now.ids.length === 5, JSON.stringify(now.ids))

    // --- Pinning ---------------------------------------------------------------------------------------------
    await app.run((id) => window.__studio.workspace.getState().pinTab(id, true), ids[2])
    now = await strip()
    check('pinning a tab moves it next to Home', now.ids[1] === ids[2] && now.pinned[1] === true, JSON.stringify(now.ids))
    await app.run((id) => window.__studio.workspace.getState().pinTab(id, true), ids[3])
    now = await strip()
    check('a second pinned tab goes after the first', now.ids[1] === ids[2] && now.ids[2] === ids[3], JSON.stringify(now.ids))
    await app.run((args) => window.__studio.workspace.getState().moveTab(args.from, args.to), { from: ids[0], to: ids[2] })
    now = await strip()
    check('an unpinned tab cannot be dragged in front of the pinned ones', now.pinned.slice(1, 3).every(Boolean) && now.ids.indexOf(ids[0]) > 2, JSON.stringify(now.ids))
    await app.run((id) => window.__studio.workspace.getState().pinTab(id, false), ids[3])
    now = await strip()
    check('unpinning puts the tab first among the unpinned', now.ids[1] === ids[2] && now.ids[2] === ids[3] && now.pinned[2] === false, JSON.stringify(now.pinned))

    // --- Close others / to the right (pinned and Home stay) ------------------------------------------------------
    await app.run((id) => window.__studio.tabsStore.closeOtherTabs(id), ids[0])
    now = await strip()
    check('Close other tabs keeps Home, the pinned tab and this tab', now.ids.length === 3 && now.ids.includes(ids[0]) && now.ids.includes(ids[2]), JSON.stringify(now.ids))
    check('closed document tabs are remembered for Reopen', now.closed >= 2, String(now.closed))

    // --- Reopen closed tab ------------------------------------------------------------------------------------------
    await app.run(() => window.__studio.commands.runCommand('window.reopenClosedTab'))
    await app.waitFor(() => window.__studio.workspace.getState().tabs.length === 4)
    now = await strip()
    check('Reopen closed tab brings back the last one closed', now.ids.length === 4 && now.closed >= 1)
    await app.run((id) => window.__studio.tabsStore.closeTabsToRight(id), ids[0])
    now = await strip()
    check('Close tabs to the right closes only the tabs after this one', now.ids[now.ids.length - 1] === ids[0] || now.ids.indexOf(ids[0]) === now.ids.length - 1, JSON.stringify(now.ids))

    // --- Duplicate as a copy ------------------------------------------------------------------------------------------
    const copy = await app.run(async (id) => {
      const before = window.__studio.workspace.getState().tabs.length
      await window.__studio.tabsStore.duplicateTab(id)
      const s = window.__studio.workspace.getState()
      const doc = s.documents[s.activeTabId]
      return { added: s.tabs.length - before, name: doc.name, path: doc.path, pages: doc.pageCount }
    }, ids[0])
    check('Duplicate opens a separate copy, with no file yet', copy.added === 1 && /\(copy\)/.test(copy.name) && copy.path === '' && copy.pages === 3, JSON.stringify(copy))

    // --- Keyboard shortcuts -----------------------------------------------------------------------------------------------
    const key = (init) => app.run((e) => window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...e })), init)
    await key({ key: 't', code: 'KeyT', ctrlKey: true })
    now = await strip()
    check('Ctrl+T goes to a new tab, which is Home', now.active === 'home', now.active)
    await key({ key: '2', code: 'Digit2', ctrlKey: true, altKey: true })
    now = await strip()
    check('Ctrl+Alt+2 goes to the second tab', now.active === now.ids[1], now.active)
    await key({ key: '9', code: 'Digit9', ctrlKey: true, altKey: true })
    now = await strip()
    check('Ctrl+Alt+9 goes to the last tab', now.active === now.ids[now.ids.length - 1], now.active)
    const closedBefore = now.closed
    await app.run(() => window.__studio.actions.closeTab(window.__studio.workspace.getState().activeTabId))
    await key({ key: 'T', code: 'KeyT', ctrlKey: true, shiftKey: true })
    await app.waitFor((n) => window.__studio.workspace.getState().closedTabs.length < n + 1, closedBefore)
    check('Ctrl+Shift+T reopens the tab just closed', true)

    // --- Session restore ----------------------------------------------------------------------------------------------------
    await app.run(() => {
      const s = window.__studio.workspace.getState()
      // Leave exactly two documents: the pinned one and the last, with the last showing.
      const keep = s.tabs.filter((tab) => tab.kind === 'document').slice(0, 2)
      for (const tab of s.tabs) if (tab.kind === 'document' && !keep.includes(tab)) window.__studio.actions.closeTab(tab.id)
      s.pinTab(keep[0].id, true)
      s.setActiveTab(keep[1].id)
    })
    await app.sleep(900)
    const saved = await app.run(() => {
      const s = window.__studio.workspace.getState()
      return s.tabs.filter((tab) => tab.kind === 'document').map((tab) => ({ path: s.documents[tab.id].path, pinned: !!tab.pinned })).concat([{ active: s.documents[s.activeTabId]?.path }])
    })
    await app.reload()
    await app.waitFor((n) => window.__studio.workspace.getState().tabs.filter((tab) => tab.kind === 'document').length === n, saved.length - 1, { timeout: 30000 })
    const restored = await app.run(() => {
      const s = window.__studio.workspace.getState()
      return s.tabs.filter((tab) => tab.kind === 'document').map((tab) => ({ path: s.documents[tab.id].path, pinned: !!tab.pinned })).concat([{ active: s.documents[s.activeTabId]?.path }])
    })
    check('after a restart the same documents come back, in order, with the pin', JSON.stringify(restored.slice(0, -1)) === JSON.stringify(saved.slice(0, -1)), JSON.stringify({ saved, restored }))
    check('and the same tab is showing', restored[restored.length - 1].active === saved[saved.length - 1].active, JSON.stringify({ saved, restored }))

    // --- Native helpers ---------------------------------------------------------------------------------------------------------
    const helpers = await app.run(async () => ({
      text: await window.api.writeClipboardText('folio test'),
      missing: await window.api.revealInFolder('C:\\no-such-folder\\missing.pdf'),
      relative: await window.api.revealInFolder('relative.pdf')
    }))
    check('the main process can copy text and refuses to reveal a file that is not there', helpers.text === true && helpers.missing === false && helpers.relative === false, JSON.stringify(helpers))


    // --- The v2 tab strip in the DOM ---------------------------------------------------------------------------------------------
    await app.run(() => window.__studio.workspace.getState().setActiveTab(window.__studio.workspace.getState().tabs[1].id))
    const dom = await app.run(() => {
      const tabs = [...document.querySelectorAll('[role="tab"][data-tab-id]')]
      return { count: tabs.length, home: tabs[0]?.getAttribute('aria-label'), kinds: tabs.map((tab) => tab.dataset.tabKind).join(), selected: tabs.filter((tab) => tab.getAttribute('aria-selected') === 'true').length }
    })
    check('the strip has a tab per tab, Home first, and exactly one selected', dom.home === 'Home' && dom.selected === 1 && dom.count === (await strip()).ids.length, JSON.stringify(dom))

    // Unsaved marker.
    const target = (await strip()).ids[(await strip()).ids.length - 1]
    await app.run(async (id) => {
      const s = window.__studio
      s.workspace.getState().setActiveTab(id)
      const f = s.annotationFactory
      await s.edits.addAnnotation(id, 0, f.shape('rectangle', 0, f.rect(60, 60, 50, 30), { color: '#E81123', width: 2, opacity: 1, fontSize: 14 }))
    }, target)
    const marked = await app.run((id) => document.querySelector(`[data-tab-id="${id}"]`)?.getAttribute('aria-label') ?? '', target)
    check('a tab with unsaved changes says so (dot, and in its accessible name)', /unsaved changes/.test(marked), marked)

    // Context menu.
    await app.run((id) => document.querySelector(`[data-tab-id="${id}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 20 })), target)
    const menu = await app.waitFor(() => {
      const items = [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent.trim())
      return items.length ? items : null
    })
    const expected = ['Close', 'Close other tabs', 'Close tabs to the right', 'Pin tab', 'Duplicate tab', 'Show in folder', 'Copy path']
    check('right-clicking a tab shows its menu', expected.every((label) => menu.some((item) => item.startsWith(label))), menu.join(' | '))
    await app.run(() => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.trim().startsWith('Pin tab')).click())
    await app.waitFor((id) => window.__studio.workspace.getState().tabs.find((tab) => tab.id === id)?.pinned === true, target)
    check('the menu pins the tab', true)
    await app.waitFor(() => !document.querySelector('[role="menuitem"]'))

    // All tabs list.
    await app.run(() => document.querySelector('button[aria-label="All tabs"]').click())
    const options = await app.waitFor(() => {
      const list = [...document.querySelectorAll('[role="option"]')]
      return list.length ? list.length : null
    })
    check('the All tabs list has an entry per tab', options === (await strip()).ids.length, String(options))
    await app.run(() => document.querySelector('[role="option"]').click())
    await app.waitFor(() => window.__studio.workspace.getState().activeTabId === 'home')
    check('choosing Home in the list goes there', true)

    // Middle-click closes.
    const before = (await strip()).ids.length
    const victim = (await strip()).ids.find((id) => id !== 'home' && id !== target)
    await app.run((id) => document.querySelector(`[data-tab-id="${id}"]`).dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })), victim)
    await app.waitFor((n) => window.__studio.workspace.getState().tabs.length === n - 1, before)
    check('a middle click closes a tab', true)

    // Overflow: many tabs, the active one stays in view, the strip scrolls.
    for (let i = 0; i < 26; i++) await app.run(() => window.__studio.commands.runCommand('create.blank'))
    await app.waitFor(() => window.__studio.workspace.getState().tabs.length >= 28, null, { timeout: 40000 })
    await app.sleep(500)
    const overflow = await app.run(() => {
      const scroller = document.querySelector('[role="tablist"][aria-label="Open tabs"]')
      const active = scroller.querySelector('[aria-selected="true"]')
      const box = scroller.getBoundingClientRect()
      const tab = active.getBoundingClientRect()
      return { scrolls: scroller.scrollWidth > scroller.clientWidth, visible: tab.left >= box.left - 1 && tab.right <= box.right + 1, width: Math.round(tab.width) }
    })
    check('with many tabs the strip scrolls and the active tab is in view', overflow.scrolls && overflow.visible, JSON.stringify(overflow))
    await shot('tabs-overflow-v2')
  }
}
