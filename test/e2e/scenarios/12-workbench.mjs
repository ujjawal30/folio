// The workbench bar (phase R3): seven modes, each mode's tools, the tool options row, hotkeys and the
// document actions. The parity part checks that every entry of every mode is reachable from the bar, wide and narrow.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const MODES = ['read', 'annotate', 'edit', 'forms', 'pages', 'protect', 'convert']

export default {
  name: 'Workbench bar: modes, tools, options row, hotkeys, actions',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const copy = (name, source) => {
      const target = join(work, name)
      copyFileSync(source, target)
      return target
    }


    const tabId = await openDoc(copy('wb-report.pdf', pdfs.report))
    const view = () =>
      app.run((id) => {
        const v = window.__studio.workspace.getState().views[id]
        return { workbench: v.workbench, mode: v.mode, tool: v.tool, pan: v.panTool, pin: v.pinTool, left: v.leftPanel, organize: v.organize }
      }, tabId)
    const click = (selector) => app.run((s) => document.querySelector(s).click(), selector)
    const exists = (selector) => app.run((s) => !!document.querySelector(s), selector)
    const key = (init, target = 'window') => app.run((arg) => (arg.target === 'window' ? window : document.querySelector(arg.target)).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...arg.init })), { init, target })

    // --- The bar and its modes ---------------------------------------------------------------------------------------------------
    const tabs = await app.run(() => [...document.querySelectorAll('[data-frame="workbench"] [role="tab"]')].map((tab) => ({ label: tab.getAttribute('aria-label'), selected: tab.getAttribute('aria-selected') })))
    check('the bar has the seven modes, Read first and chosen', tabs.map((t) => t.label).join() === 'Read,Annotate,Edit,Forms & Sign,Pages,Protect,Convert' && tabs[0].selected === 'true', JSON.stringify(tabs))
    check('the floating quick palette and the old panel tabs are gone', !(await exists('[aria-label="Quick tools"]')) && !(await exists('[aria-label="Document commands"]')))
    check('the palette button and the document actions are at the right end', !(await exists('input[aria-label="Find text or tools"]')) && (await exists('button[aria-label="Search or run a command"]')) && (await exists('button[aria-label="Undo"]')) && (await exists('button[aria-label="Save"]')) && (await exists('button[aria-label="Print"]')))
    await app.setViewport(1650, 900, 1)
    const paletteButton = await app.run(() => {
      const bar = document.querySelector('[data-frame="workbench"]')
      const button = bar.querySelector('button[aria-label="Search or run a command"]')
      const undo = bar.querySelector('button[aria-label="Undo"]')
      const label = [...button.querySelectorAll('span')].find((el) => el.textContent === 'Search or run a command')
      const range = document.createRange()
      if (label?.firstChild) range.selectNodeContents(label.firstChild)
      const barRect = bar.getBoundingClientRect()
      const btnRect = button.getBoundingClientRect()
      const undoRect = undo.getBoundingClientRect()
      return {
        fitsBar: btnRect.top >= barRect.top && btnRect.bottom <= barRect.bottom,
        sameHeight: Math.round(btnRect.height) === Math.round(undoRect.height),
        singleLine: !!label && range.getClientRects().length === 1 && label.scrollWidth <= label.clientWidth
      }
    })
    await app.clearViewport()
    check('the palette button aligns with the toolbar and keeps its label on one line', paletteButton.fitsBar && paletteButton.sameHeight && paletteButton.singleLine, JSON.stringify(paletteButton))

    // --- Parity: every entry of every mode is reachable ------------------------------------------------------------------------------
    // The keys a mode's table promises, worked out in the page from the live table.
    const expectedKeys = (mode) =>
      app.run((id) => {
        const found = window.__studio.modes.MODES.find((m) => m.id === id)
        return found.groups.flatMap((g) =>
          g.entries.map((e) => (e.kind === 'command' ? `command:${e.id}` : e.kind === 'page-tool' ? `tool:${e.tool}` : e.kind === 'view-tool' ? `view:${e.action}` : `form:${e.form}`))
        )
      }, mode)
    // What the bar actually offers: buttons, split-button menus' entries, and the More menu's items.
    const offered = async () => {
      const direct = await app.run(() => {
        const keys = new Set()
        for (const el of document.querySelectorAll('[data-frame="workbench"] [data-entry]')) keys.add(el.getAttribute('data-entry'))
        for (const el of document.querySelectorAll('[data-frame="workbench"] [data-group-entries]')) for (const k of el.getAttribute('data-group-entries').split(' ')) keys.add(k)
        return [...keys]
      })
      const overflow = await exists('[data-frame="workbench"] [data-overflow="true"]')
      let more = []
      if (overflow) {
        await click('[data-frame="workbench"] [data-overflow="true"]')
        await app.waitFor(() => !!document.querySelector('[role="menu"] [data-entry]'))
        more = await app.run(() => [...document.querySelectorAll('[role="menu"] [data-entry]')].map((el) => el.getAttribute('data-entry')))
        await app.click(700, 600)
        await app.waitFor(() => !document.querySelector('[role="menu"]'))
      }
      return { keys: new Set([...direct, ...more]), overflow }
    }
    const parity = async (label) => {
      for (const mode of MODES) {
        await click(`[data-frame="workbench"] [role="tab"][data-mode="${mode}"]`)
        await app.waitFor((m) => window.__studio.workspace.getState().views[Object.keys(window.__studio.workspace.getState().views).pop()].workbench === m, mode)
        await app.sleep(250)
        const expected = await expectedKeys(mode)
        const { keys, overflow } = await offered()
        const missing = expected.filter((k) => !keys.has(k))
        check(`${label}: every ${mode} entry is on the bar${overflow ? ' or in its More menu' : ''} (${expected.length})`, missing.length === 0, `Missing: ${missing.join(', ')}`)
      }
    }
    await parity('wide')
    await app.setViewport(950, 700, 1)
    await parity('narrow (950 px)')
    await app.clearViewport()

    // --- Choosing a mode ends the old one ----------------------------------------------------------------------------------------------
    await click('[data-frame="workbench"] [role="tab"][data-mode="edit"]')
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].mode === 'edit', tabId)
    let v = await view()
    check('the Edit mode starts editing and opens its panel in the dock', v.mode === 'edit' && v.left === 'edit' && (await exists('[data-frame="inspector"]')), JSON.stringify(v))
    await click('[data-frame="workbench"] [role="tab"][data-mode="annotate"]')
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].mode === 'view', tabId)
    v = await view()
    check('moving to Annotate ends editing and closes the Edit panel', v.workbench === 'annotate' && v.mode === 'view' && v.left === null && !(await exists('[data-frame="inspector"]')), JSON.stringify(v))

    // --- Tools, the options row and the split buttons -----------------------------------------------------------------------------------
    check('there is no options row under the toolbar', !(await exists('[data-frame="tool-options"]')))
    await click('[data-entry="tool:note"]')
    v = await view()
    check('picking the comment tool arms it', v.tool === 'note' && v.mode === 'comment', JSON.stringify(v))
    check('and the Inspector shows its colour and the keep-selected option, not a row under the toolbar', (await exists('[data-frame="inspector"] [role="group"][aria-label="Color"]')) && !(await exists('[data-frame="tool-options"]')))
    await click('[data-frame="inspector"] button[aria-label="Color: Orange"]')
    const saved = await app.run(() => JSON.parse(localStorage.getItem('folio.tool-styles') ?? '{}').note?.color)
    check('choosing a colour is remembered for the tool', typeof saved === 'string' && saved.toLowerCase() === '#ff8c00', String(saved))
    await click('[data-entry="tool:note"]')
    v = await view()
    check('choosing the armed tool again puts it away', v.tool === 'select', JSON.stringify(v))

    await click('button[aria-label="Mark up text: more tools"]')
    await app.waitFor(() => document.querySelectorAll('[role="menuitem"][data-entry]').length >= 4)
    await app.run(() => [...document.querySelectorAll('[role="menuitem"][data-entry]')].find((item) => item.getAttribute('data-entry') === 'tool:underline').click())
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].tool === 'underline', tabId)
    check('the markup split button arms the chosen tool and shows it', (await exists('[data-split="markup"] [data-entry="tool:underline"]')) && (await view()).tool === 'underline')
    await shot('workbench-annotate')
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { tool: 'select', mode: 'view' }), tabId)

    // --- Hotkeys ------------------------------------------------------------------------------------------------------------------------------------
    await key({ key: '3', code: 'Digit3', altKey: true })
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].workbench === 'edit', tabId)
    check('Alt+3 shows the third mode', true)
    await key({ key: '1', code: 'Digit1', altKey: true })
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].workbench === 'read', tabId)
    check('Alt+1 goes back to Read', true)
    await key({ key: 'h', code: 'KeyH' })
    check('H picks the pan tool', (await view()).pan === true)
    await key({ key: 'v', code: 'KeyV' })
    check('V goes back to Select', (await view()).pan === false)
    await key({ key: 'n', code: 'KeyN' })
    check('N picks the comment tool', (await view()).tool === 'note')
    await key({ key: 'v', code: 'KeyV' })
    await click('button[aria-label="Search or run a command"]')
    await app.waitFor(() => !!document.querySelector('input[aria-label="Search commands, tools, files and pages"]'))
    await key({ key: 'n', code: 'KeyN' }, 'input[aria-label="Search commands, tools, files and pages"]')
    check('hotkeys are ignored while typing in a box (the palette)', (await view()).tool === 'select')
    await key({ key: 'Escape' }, 'input[aria-label="Search commands, tools, files and pages"]')
    await app.waitFor(() => !document.querySelector('[data-frame="palette"]'))

    // --- The bar follows what you do ----------------------------------------------------------------------------------------------------------------
    await app.run(() => window.__studio.actions.launchTool('protect'))
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].workbench === 'protect', tabId)
    check('opening the Protect tool from anywhere shows the Protect mode', true)
    await app.run(() => window.__studio.actions.launchTool('fill-sign'))
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].workbench === 'forms', tabId)
    check('opening Fill & Sign shows Forms & Sign', true)
    await app.run(() => window.__studio.commands.runCommand('redact.mark'))
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].workbench === 'protect', tabId)
    check('starting Redact shows Protect', true)
    await click('[data-frame="workbench"] [role="tab"][data-mode="read"]')
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].mode === 'view', tabId)

    // --- Commands on the bar ------------------------------------------------------------------------------------------------------------------------------
    await click('[data-frame="workbench"] [role="tab"][data-mode="pages"]')
    await click('[data-entry="command:pages.rotateCw"]')
    await app.waitFor((id) => { const p = window.__studio.workspace.getState().documents[id].pages[0]; return p.width > p.height }, tabId)
    check('a Pages command on the bar rotates the page', true)
    await click('button[aria-label="Undo"]')
    await app.waitFor((id) => { const p = window.__studio.workspace.getState().documents[id].pages[0]; return p.width < p.height }, tabId)
    check('Undo on the bar takes it back', true)

    await app.run(async (id) => {
      const s = window.__studio
      const f = s.annotationFactory
      await s.edits.addAnnotation(id, 0, f.shape('rectangle', 0, f.rect(60, 60, 50, 30), { color: '#E81123', width: 2, opacity: 1, fontSize: 14 }))
    }, tabId)
    await click('button[aria-label="Save"]')
    await app.waitFor((id) => window.__studio.markup.getState().docs[id].dirty === false, tabId)
    check('Save on the bar writes the file', true)
    check('with nothing unsaved, Save is greyed', await app.run(() => document.querySelector('button[aria-label="Save"]').disabled === true))

    // --- Each tab keeps its own mode ---------------------------------------------------------------------------------------------------------------------
    await click('[data-frame="workbench"] [role="tab"][data-mode="protect"]')
    const second = await openDoc(copy('wb-invoice.pdf', pdfs.invoice))
    const secondMode = await app.run((id) => window.__studio.workspace.getState().views[id].workbench, second)
    const firstMode = await app.run((id) => window.__studio.workspace.getState().views[id].workbench, tabId)
    check('a new document starts in Read while the first keeps Protect', secondMode === 'read' && firstMode === 'protect', `${secondMode} / ${firstMode}`)
  }
}
