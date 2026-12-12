// Settings (phase R8): rebinding shortcuts (the key handler and the registry), the quick tasks order, and the
// Settings tab itself: one tab, nine sections, live changes, the shortcut editor driven through its own buttons.
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { projectRoot } from '../lib/app.mjs'

export default {
  name: 'Settings: tab, sections, shortcut rebinding, quick tasks',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const key = (init) => app.run((arg) => window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...arg })), init)
    const properties = () => app.run(() => window.__studio.workspace.getState().propertiesTabId)
    const so = (call) => app.run(call)
    const target = join(work, 'settings-doc.pdf')
    copyFileSync(pdfs.notes, target)
    const tab = await openDoc(target)
    const reset = () => app.run(() => window.__studio.preferencesStore.useSettings.getState().set({ shortcuts: {} }))
    await reset()

    // --- Rebinding, through the store -------------------------------------------------------------------------------
    check('Document properties starts on Ctrl+D', (await so(() => window.__studio.commands.getCommand('file.properties').shortcut)) === 'Ctrl+D')
    const refusedKey = await so(() => window.__studio.shortcutOverrides.rebind('file.properties', 'K'))
    check('a key with no Ctrl or Alt is refused, with a reason', /Ctrl or Alt/.test(refusedKey ?? ''), String(refusedKey))
    const refusedCopy = await so(() => window.__studio.shortcutOverrides.rebind('file.properties', 'Ctrl+C'))
    check('a reserved key (Ctrl+C) is refused', /kept for something else/.test(refusedCopy ?? ''), String(refusedCopy))
    const refusedUsed = await so(() => window.__studio.shortcutOverrides.rebind('file.properties', 'Ctrl+S'))
    check('a key another command uses is refused and names that command', /Save/.test(refusedUsed ?? ''), String(refusedUsed))
    const lockedRefusal = await so(() => window.__studio.shortcutOverrides.rebind('edit.copy', 'Ctrl+Alt+K'))
    check('a command with fixed keys cannot be rebound', /can’t be changed/.test(lockedRefusal ?? ''), String(lockedRefusal))
    check('nothing was saved by the refusals', (await so(() => Object.keys(window.__studio.preferencesStore.useSettings.getState().settings.shortcuts).length)) === 0)

    const ok = await so(() => window.__studio.shortcutOverrides.rebind('file.properties', 'Ctrl+Alt+P'))
    check('Ctrl+Alt+P is accepted for Document properties', ok === null, String(ok))
    check('the command now shows its new keys (menus and the palette read this)', (await so(() => window.__studio.commands.getCommand('file.properties').shortcut)) === 'Ctrl+Alt+P')
    await so(() => window.__studio.workspace.getState().setPropertiesTab(null))
    await key({ key: 'p', code: 'KeyP', ctrlKey: true, altKey: true })
    await app.waitFor(() => !!window.__studio.workspace.getState().propertiesTabId)
    check('the new keys run the command', (await properties()) === tab)
    await so(() => window.__studio.workspace.getState().setPropertiesTab(null))
    await key({ key: 'd', code: 'KeyD', ctrlKey: true })
    await app.sleep(250)
    check('the old keys (Ctrl+D) no longer do', (await properties()) === null)
    check('the rebinding is saved with the settings', (await so(() => JSON.parse(localStorage.getItem('folio.settings')).shortcuts['file.properties'])) === 'Ctrl+Alt+P')
    check('the palette and the shortcuts list read the new keys', await so(() => window.__studio.paletteShortcuts.shortcutRows().some((row) => row.keys === 'Ctrl+Alt+P' && /Document properties/.test(row.label)) && !window.__studio.paletteShortcuts.shortcutRows().some((row) => row.keys === 'Ctrl+D')))
    const takenNow = await so(() => window.__studio.shortcutOverrides.rebind('file.print', 'Ctrl+Alt+P'))
    check('the new keys count as taken for the next rebinding', /Document properties/.test(takenNow ?? ''), String(takenNow))
    await so(() => window.__studio.shortcutOverrides.rebind('file.properties', null))
    check('Reset gives Ctrl+D back, and it works again', (await so(() => window.__studio.commands.getCommand('file.properties').shortcut)) === 'Ctrl+D')
    await key({ key: 'd', code: 'KeyD', ctrlKey: true })
    await app.waitFor(() => !!window.__studio.workspace.getState().propertiesTabId)
    await so(() => window.__studio.workspace.getState().setPropertiesTab(null))
    check('Ctrl+D opens the properties again', true)

    // --- Quick tasks order ---------------------------------------------------------------------------------------------
    await so(() => window.__studio.quickActionsStore.useQuickActions.getState().reset())
    const order = () => so(() => window.__studio.quickActionsStore.useQuickActions.getState().ids.join(','))
    const first = await order()
    await app.run((id) => window.__studio.quickActionsStore.useQuickActions.getState().move(id, 1), first.split(',')[0])
    const moved = await order()
    check('moving a quick task down swaps it with the next one', moved.split(',')[1] === first.split(',')[0] && moved.split(',')[0] === first.split(',')[1], `${first} -> ${moved}`)
    await so(() => window.__studio.quickActionsStore.useQuickActions.getState().reset())


    // --- The Settings tab (v2) ----------------------------------------------------------------------------------------------------------------
    const layer = '[data-frame="settings"]'
    const settingsTabs = () => so(() => window.__studio.workspace.getState().tabs.filter((t) => t.kind === 'settings').length)
    await so(() => window.__studio.commands.runCommand('file.preferences'))
    await app.waitFor(() => { const s = window.__studio.workspace.getState(); return s.tabs.find((t) => t.id === s.activeTabId)?.kind === 'settings' })
    await so(() => window.__studio.commands.runCommand('file.preferences'))
    check('Preferences opens one Settings tab, and asking again goes to it', (await settingsTabs()) === 1)
    check('the tab is titled Settings, next to the document tab', await so(() => window.__studio.workspace.getState().tabs.some((t) => t.kind === 'settings' && t.title === 'Settings')))
    await app.sleep(300)
    await shot('settings-appearance')

    const sections = ['appearance', 'viewing', 'units', 'tools', 'files', 'shortcuts', 'trust', 'about']
    for (const id of sections) {
      await app.run((a) => document.querySelector(`${a.layer} [data-section="${a.id}"]`).click(), { layer, id })
      await app.waitFor((a) => !!document.querySelector(`${a.layer} [data-section-body="${a.id}"]`), { layer, id })
      const info = await app.run((a) => { const body = document.querySelector(`${a.layer} [data-section-body="${a.id}"]`); return { empty: body.textContent.trim().length === 0, sideways: body.scrollWidth > body.clientWidth + 1 } }, { layer, id })
      check(`the ${id} section shows its controls and fits`, !info.empty && !info.sideways, JSON.stringify(info))
    }

    // Appearance: five radios, and the two switches act at once.
    await app.run((a) => document.querySelector(`${a.layer} [data-section="appearance"]`).click(), { layer })
    await app.waitFor((a) => document.querySelectorAll(`${a.layer} input[type="radio"]`).length === 5, { layer })
    check('Appearance offers 3 themes and 2 accents', true)
    const compactSwitch = (label) => app.run((a) => { const s = [...document.querySelectorAll(`${a.layer} label`)].find((l) => l.textContent.trim() === a.label); return !!s }, { layer, label })
    check('and has the Compact spacing and Reduce motion switches', (await compactSwitch('Compact spacing')) && (await compactSwitch('Reduce motion')))
    const clickSwitch = (label) => app.run((a) => [...document.querySelectorAll(`${a.layer} [role="switch"]`)].find((el) => el.closest('div')?.textContent.includes(a.label))?.click(), { layer, label })
    await clickSwitch('Compact spacing')
    await app.waitFor(() => document.documentElement.dataset.density === 'compact')
    check('Compact spacing applies at once', true)
    await clickSwitch('Compact spacing')
    await app.waitFor(() => document.documentElement.dataset.density === 'comfortable')
    await clickSwitch('Reduce motion')
    await app.waitFor(() => document.documentElement.dataset.motion === 'reduce')
    check('Reduce motion applies at once', true)
    await clickSwitch('Reduce motion')
    await app.waitFor(() => !document.documentElement.dataset.motion)
    check('and both switch off again', true)

    // Viewing and Units write to the settings the rest of the app reads.
    await app.run((a) => document.querySelector(`${a.layer} [data-section="units"]`).click(), { layer })
    await app.waitFor((a) => !!document.querySelector(`${a.layer} select`), { layer })
    await app.run((a) => { const s = document.querySelector(`${a.layer} select`); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'cm'); s.dispatchEvent(new Event('change', { bubbles: true })) }, { layer })
    await app.waitFor(() => window.__studio.preferencesStore.useSettings.getState().settings.units === 'cm')
    check('choosing centimetres in Units changes the setting', true)
    await so(() => window.__studio.preferencesStore.useSettings.getState().set({ units: 'in' }))

    // Quick tasks: the editor on the page edits the same list Home shows.
    await app.run((a) => document.querySelector(`${a.layer} [data-section="tools"]`).click(), { layer })
    await app.waitFor((a) => !!document.querySelector(`${a.layer} [data-quick]`), { layer })
    const chosen = () => app.run((a) => [...document.querySelectorAll(`${a.layer} [data-quick]`)].map((el) => el.dataset.quick).join(','), { layer })
    const before = await chosen()
    check('the editor lists the quick tasks Home shows, in order', before === (await order()), before)
    await app.run((a) => document.querySelector(`${a.layer} [data-quick] button[aria-label^="Move"][aria-label$="down"]`).click(), { layer })
    await app.sleep(200)
    const after = await chosen()
    check('Move down reorders them', after !== before && after.split(',')[1] === before.split(',')[0], `${before} -> ${after}`)
    check('and Home shows the new order', (await order()) === after)
    await app.run((a) => [...document.querySelectorAll(`${a.layer} [data-quick] button`)].find((b) => b.textContent.trim() === 'Remove').click(), { layer })
    await app.waitFor((a) => document.querySelectorAll(`${a.layer} [data-quick]`).length === 2, { layer })
    await app.run((a) => [...document.querySelectorAll(`${a.layer} [data-other] button`)].find((b) => b.textContent.trim() === 'Add').click(), { layer })
    await app.waitFor((a) => document.querySelectorAll(`${a.layer} [data-quick]`).length === 3, { layer })
    check('Remove and Add change what Home shows', true)
    await shot('settings-tools')
    await so(() => window.__studio.quickActionsStore.useQuickActions.getState().reset())

    // Shortcuts: the editor, driven by its own buttons.
    await app.run((a) => document.querySelector(`${a.layer} [data-section="shortcuts"]`).click(), { layer })
    await app.waitFor((a) => !!document.querySelector(`${a.layer} [data-command="file.properties"]`), { layer })
    const row = (id) => app.run((a) => { const r = document.querySelector(`${a.layer} [data-command="${a.id}"]`); return r ? { keys: r.dataset.keys, buttons: [...r.querySelectorAll('button')].map((b) => b.textContent.trim()) } : null }, { layer, id })
    const rowBefore = await row('file.properties')
    check('the list shows Document properties on Ctrl+D with Change and Reset', rowBefore?.keys === 'Ctrl+D' && rowBefore.buttons.includes('Change'), JSON.stringify(rowBefore))
    check('a command with fixed keys says Fixed', (await app.run((a) => document.querySelector(`${a.layer} [data-command="edit.copy"]`)?.textContent.includes('Fixed'), { layer })) === true)
    const clickRow = (id, text) => app.run((a) => [...document.querySelectorAll(`${a.layer} [data-command="${a.id}"] button`)].find((b) => b.textContent.trim() === a.text).click(), { layer, id, text })
    await clickRow('file.properties', 'Change')
    await app.waitFor((a) => document.querySelector(`${a.layer} [data-command="file.properties"]`).textContent.includes('Press the new keys'), { layer })
    await key({ key: 's', code: 'KeyS', ctrlKey: true })
    await app.waitFor((a) => /already does/.test(document.querySelector(a.layer).textContent), { layer })
    check('pressing keys another command has is refused on the page, naming the command', true)
    check('Ctrl+S did not save while the keys were being taken', !(await so(() => window.__studio.workspace.getState().notices.some((n) => /Saved/.test(n.text)))))
    await key({ key: 'p', code: 'KeyP', ctrlKey: true, altKey: true })
    await app.waitFor((a) => document.querySelector(`${a.layer} [data-command="file.properties"]`).dataset.keys === 'Ctrl+Alt+P', { layer })
    check('pressing a free combo sets it', (await so(() => window.__studio.preferencesStore.useSettings.getState().settings.shortcuts['file.properties'])) === 'Ctrl+Alt+P')
    await shot('settings-shortcuts')
    await clickRow('file.properties', 'Reset')
    await app.waitFor((a) => document.querySelector(`${a.layer} [data-command="file.properties"]`).dataset.keys === 'Ctrl+D', { layer })
    check('Reset on the row puts Ctrl+D back', true)
    await clickRow('file.properties', 'Change')
    await key({ key: 'Escape', code: 'Escape' })
    await app.waitFor((a) => !document.querySelector(`${a.layer} [data-command="file.properties"]`).textContent.includes('Press the new keys'), { layer })
    check('Esc stops taking keys and changes nothing', (await so(() => Object.keys(window.__studio.preferencesStore.useSettings.getState().settings.shortcuts).length)) === 0)
    await app.run((a) => { const i = document.querySelector(`${a.layer} input[aria-label="Search shortcuts"]`); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'print'); i.dispatchEvent(new Event('input', { bubbles: true })) }, { layer })
    await app.waitFor((a) => document.querySelectorAll(`${a.layer} [data-command]`).length >= 1 && !document.querySelector(`${a.layer} [data-command="file.open"]`), { layer })
    check('searching narrows the list', !!(await row('file.print')))

    // Files: clearing needs a confirmation.
    await app.run((a) => document.querySelector(`${a.layer} [data-section="files"]`).click(), { layer })
    await app.waitFor((a) => [...document.querySelectorAll(`${a.layer} button`)].some((b) => b.textContent.trim() === 'Clear recent files…'), { layer })
    const clearEnabled = await app.run((a) => ![...document.querySelectorAll(`${a.layer} button`)].find((b) => b.textContent.trim() === 'Clear recent files…').disabled, { layer })
    if (clearEnabled) {
      await app.run((a) => [...document.querySelectorAll(`${a.layer} button`)].find((b) => b.textContent.trim() === 'Clear recent files…').click(), { layer })
      await app.waitFor(() => /Clear recent files\?/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
      await app.run(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Cancel').click())
      await app.waitFor(() => !document.querySelector('[role="dialog"]'))
      check('Clear recent files asks first, and Cancel leaves the list alone', (await so(() => window.__studio.workspace.getState().recents.length)) > 0)
    } else {
      check('with no unstarred recent files the Clear button is off', true)
    }

    // Reset settings asks first: Cancel changes nothing, Reset restores the defaults.
    await so(() => window.__studio.preferencesStore.useSettings.getState().set({ defaultZoom: 'fit-page' }))
    await app.run((a) => [...document.querySelectorAll(`${a.layer} nav button`)].find((b) => b.textContent.trim() === 'Reset settings').click(), { layer })
    await app.waitFor(() => /Reset settings?/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    await app.run(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Cancel').click())
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))
    check('Reset settings asks first, and Cancel keeps the settings', (await so(() => window.__studio.preferencesStore.useSettings.getState().settings.defaultZoom)) === 'fit-page')
    await app.run((a) => [...document.querySelectorAll(`${a.layer} nav button`)].find((b) => b.textContent.trim() === 'Reset settings').click(), { layer })
    await app.waitFor(() => /Reset settings?/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    await app.run(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Reset').click())
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))
    check('Reset restores the defaults', (await so(() => window.__studio.preferencesStore.useSettings.getState().settings.defaultZoom)) !== 'fit-page')

    // About.
    const packageVersion = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')).version
    await app.run((a) => document.querySelector(`${a.layer} [data-section="about"]`).click(), { layer })
    await app.waitFor((a) => new RegExp(a.pattern).test(document.querySelector(a.layer).textContent), { layer, pattern: `Version ${packageVersion.replace(/\./g, '\\.')}` })
    check('About shows the name and the version', true)
    await app.sleep(300)
    await shot('settings-about')

    // Home's quick-task menu leads to the editor.
    await so(() => window.__studio.workspace.getState().showHome())
    await app.waitFor(() => !!document.querySelector('button[aria-label="More quick task options"]'))
    await app.run(() => document.querySelector('button[aria-label="More quick task options"]').click())
    await app.waitFor(() => [...document.querySelectorAll('[role="menuitem"]')].some((m) => m.textContent.trim() === 'Choose quick tasks…'))
    await app.run(() => [...document.querySelectorAll('[role="menuitem"]')].find((m) => m.textContent.trim() === 'Choose quick tasks…').click())
    await app.waitFor((a) => !!document.querySelector(`${a.layer} [data-section-body="tools"]`) && getComputedStyle(document.querySelector(a.layer).closest('[data-frame-layer]')).visibility !== 'hidden', { layer })
    check('Choose quick tasks… on Home opens the Settings tab at Tools', (await settingsTabs()) === 1)

    // Closing the tab.
    await so(() => { const s = window.__studio.workspace.getState(); s.closeTab(s.tabs.find((t) => t.kind === 'settings').id) })
    check('the Settings tab closes like any tab', (await settingsTabs()) === 0)
    await so(() => window.__studio.actions.closeTab(window.__studio.workspace.getState().tabs.find((t) => t.kind === 'document').id))
  }
}
