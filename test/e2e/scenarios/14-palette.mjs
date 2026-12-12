// The command palette (Ctrl+K) and the keyboard shortcuts overlay (Ctrl+/).
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const INPUT = 'input[aria-label="Search commands, tools, files and pages"]'
const PALETTE = '[data-frame="palette"]'

export default {
  name: 'Command palette and shortcuts overlay',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const copy = (name, source) => {
      const target = join(work, name)
      copyFileSync(source, target)
      return target
    }
    const key = (init, target = 'window') => app.run((arg) => (arg.target === 'window' ? window : document.querySelector(arg.target)).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...arg.init })), { init, target })
    const exists = (selector) => app.run((s) => !!document.querySelector(s), selector)
    const open = async (initial = '') => {
      await key({ key: 'k', code: 'KeyK', ctrlKey: true })
      await app.waitFor((s) => !!document.querySelector(s), INPUT)
      if (initial) await type(initial)
    }
    const type = async (text) => {
      await app.run((value) => {
        const input = document.querySelector('input[aria-label="Search commands, tools, files and pages"]')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }, text)
      await app.sleep(120)
    }
    const items = () => app.run(() => [...document.querySelectorAll('[data-frame="palette"] [role="option"]')].map((row) => ({ key: row.dataset.item, selected: row.getAttribute('aria-selected') === 'true', disabled: row.getAttribute('aria-disabled') === 'true', text: row.textContent })))
    const close = async () => {
      await key({ key: 'Escape' }, INPUT)
      await app.waitFor((s) => !document.querySelector(s), PALETTE)
    }

    // --- Opening, closing, and with no file open ----------------------------------------------------------------------------------
    check('the palette is not showing at the start', !(await exists(PALETTE)))
    await open()
    check('Ctrl+K opens it, with the box focused', (await app.run(() => document.activeElement?.getAttribute('aria-label'))) === 'Search commands, tools, files and pages')
    check('and it no longer opens Preferences', !(await app.run(() => [...document.querySelectorAll('[role="dialog"]')].some((d) => d.textContent.includes('Preferences')))))
    await close()
    check('Esc closes it', true)
    await key({ key: 'k', code: 'KeyK', ctrlKey: true })
    await app.waitFor((s) => !!document.querySelector(s), PALETTE)
    await key({ key: 'k', code: 'KeyK', ctrlKey: true })
    await app.waitFor((s) => !document.querySelector(s), PALETTE)
    check('Ctrl+K again closes it', true)

    await open('save')
    let list = await items()
    const save = list.find((item) => item.key === 'command:file.save')
    check('with no file open, Save is listed but greyed, saying why', !!save && save.disabled && /Open a PDF first/.test(save.text), JSON.stringify(save))
    await key({ key: 'Enter' }, INPUT)
    await app.sleep(200)
    check('Enter on a greyed command does nothing and the palette stays', await exists(PALETTE))
    await type('compress')
    list = await items()
    const tool = list.find((item) => item.key === 'tool:compress')
    check('tools are listed by name, in their own section', !!tool && /Reduce file size/.test(tool.text), list.map((i) => i.key).join())
    await close()

    // --- With a document open --------------------------------------------------------------------------------------------------------
    const tabId = await openDoc(copy('pal-report.pdf', pdfs.report))
    await open('rotate view cl')
    list = await items()
    check('with the shortcut and where the command lives shown', list.some((i) => i.key === 'command:view.rotateView' && /View/.test(i.text)), list.map((i) => i.key).join())
    await close()
    await open('rotate pages cl')
    list = await items()
    check('commands are found by a few letters of their name, best first', list[0]?.key === 'command:pages.rotateCw', list.map((i) => i.key).join())
    await key({ key: 'Enter' }, INPUT)
    await app.waitFor((s) => !document.querySelector(s), PALETTE)
    await app.waitFor((id) => { const p = window.__studio.workspace.getState().documents[id].pages[0]; return p.width > p.height }, tabId)
    check('Enter runs the first one and the page turns', true)

    await open('')
    list = await items()
    check('with nothing typed, the command just run is under Recent', list[0]?.key === 'command:pages.rotateCw' && list.some((i) => i.key.startsWith('file:')), list.map((i) => i.key).join())
    await close()

    await open('>zoom')
    list = await items()
    check('a > starts a commands-only search', list.length > 0 && list.every((i) => i.key.startsWith('command:')), list.map((i) => i.key).join())
    await close()

    await open('#2')
    list = await items()
    check('# and a number offers to go to that page', list[0]?.key === 'page:2')
    await key({ key: 'Enter' }, INPUT)
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].currentPage === 1, tabId)
    check('Enter goes there', true)
    await open('3')
    list = await items()
    check('a bare number offers the page too', list[0]?.key === 'page:3')
    await close()
    await open('#99')
    check('a page that does not exist says so', (await app.run((s) => document.querySelector(s).textContent, PALETTE)).includes('Type a page number from 1 to 3'))
    await close()

    await open('/quarterly')
    list = await items()
    check('/ searches the document', list.length === 1 && list[0].key === 'search:document')
    await key({ key: 'Enter' }, INPUT)
    await app.waitFor((id) => window.__studio.workspace.getState().views[id].search.query === 'quarterly', tabId)
    check('Enter runs the search', true)
    await app.run((id) => window.__studio.actions.closeSearch(id), tabId)

    await open('@')
    await app.sleep(500)
    check('@ says when a document has no bookmarks', (await app.run((s) => document.querySelector(s).textContent, PALETTE)).includes('no bookmarks'))
    await close()

    await open('pal-rep')
    list = await items()
    check('recent files are listed and found by name', list.some((i) => i.key.startsWith('file:') && /pal-report/.test(i.text)), list.map((i) => i.key).join())
    await close()

    const themeBefore = (await app.run(() => window.api.getAppearance())).themeSource
    await open('dark')
    list = await items()
    const dark = list.find((i) => i.key === 'setting:theme:dark')
    check('settings can be changed from the palette', !!dark)
    await app.run(() => document.querySelector('[data-item="setting:theme:dark"]').click())
    await app.waitFor(async () => (await window.api.getAppearance()).themeSource === 'dark')
    check('choosing "Theme: dark" does it', true)
    await app.run((source) => window.api.setThemeSource(source), themeBefore)
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { currentPage: 0 }), tabId)

    await open('edit text')
    await shot('palette')
    await close()

    // --- Preferences moved to Ctrl+, --------------------------------------------------------------------------------------------------
    await key({ key: ',', code: 'Comma', ctrlKey: true })
    await app.waitFor(() => { const s = window.__studio.workspace.getState(); return s.tabs.find((t) => t.id === s.activeTabId)?.kind === 'settings' })
    check('Ctrl+, opens the Settings tab', true)
    await app.run(() => { const s = window.__studio.workspace.getState(); s.closeTab(s.activeTabId) })
    await app.waitFor(() => !window.__studio.workspace.getState().tabs.some((t) => t.kind === 'settings'))

    // --- Shortcuts overlay -------------------------------------------------------------------------------------------------------------
    await key({ key: '/', code: 'Slash', ctrlKey: true })
    await app.waitFor(() => !!document.querySelector('[data-frame="shortcuts-list"]'))
    check('Ctrl+/ shows the keyboard shortcuts', true)
    const missing = await app.run(() => {
      const text = document.querySelector('[data-frame="shortcuts-list"]').textContent
      const absent = []
      for (const command of window.__studio.commands.allCommands()) {
        if (!command.shortcut) continue
        const label = command.label.replace(/…$/, '')
        const row = [...document.querySelectorAll('[data-shortcut]')].find((r) => r.dataset.shortcut === command.shortcut && r.textContent.includes(label))
        if (!row) absent.push(`${command.shortcut} ${label}`)
      }
      for (const extra of ['Alt+1 to Alt+7', 'V', 'H', 'Ctrl+Alt+1 to Ctrl+Alt+9', 'Esc']) if (!document.querySelector(`[data-shortcut="${extra}"]`)) absent.push(extra)
      if (!text.includes('Select tool')) absent.push('Select tool')
      return absent
    })
    check('it lists every command that has a shortcut, and the keys that are not commands', missing.length === 0, missing.join('\n'))
    await app.run(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Close').click())
    await app.waitFor(() => !document.querySelector('[data-frame="shortcuts-list"]'))
    await key({ key: '?', code: 'Slash', shiftKey: true })
    await app.waitFor(() => !!document.querySelector('[data-frame="shortcuts-list"]'))
    check('? shows them too', true)
    await app.run(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Close').click())
    await app.waitFor(() => !document.querySelector('[data-frame="shortcuts-list"]'))

    // --- The button on the v2 bar -------------------------------------------------------------------------------------------------------
    await app.run(() => document.querySelector('button[aria-label="Search or run a command"]').click())
    await app.waitFor((s) => !!document.querySelector(s), PALETTE)
    check('the toolbar button opens the palette', true)
    await close()
  }
}
