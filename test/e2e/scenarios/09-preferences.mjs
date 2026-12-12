// Preferences: the Settings tab opens, and the theme and accent choices reach the main process and come back.
export default {
  name: 'Preferences: theme and accent',
  async run({ app, check, shot }) {
    const openPrefs = async () => {
      await app.run(() => window.__studio.commands.runCommand('file.preferences'))
      await app.waitFor(() => { const s = window.__studio.workspace.getState(); return s.tabs.find((t) => t.id === s.activeTabId)?.kind === 'settings' })
    }
    const closePrefs = async () => {
      await app.run(() => { const s = window.__studio.workspace.getState(); if (s.tabs.find((t) => t.id === s.activeTabId)?.kind === 'settings') s.closeTab(s.activeTabId) })
      await app.waitFor(() => !window.__studio.workspace.getState().tabs.some((t) => t.kind === 'settings'))
    }
    await openPrefs()
    check('the Preferences command opens the Settings tab', true)
    await app.sleep(300)
    await shot('preferences')

    const radios = () => app.run(() => [...document.querySelectorAll('input[type="radio"]')].map((radio) => ({ value: radio.value, checked: radio.checked })))
    const list = await radios()
    check('theme (3) and accent (2) choices are shown', list.length === 5, JSON.stringify(list))

    const appearance = () => app.run(() => window.api.getAppearance())
    const before = await appearance()

    // Clicks a radio and waits until the page shows it chosen and the main process has saved it.
    const choose = async (index, key, value) => {
      await app.run((i) => document.querySelectorAll('input[type="radio"]')[i].click(), index)
      await app.waitFor((i) => document.querySelectorAll('input[type="radio"]')[i].checked, index)
      await app.waitFor(async (arg) => (await window.api.getAppearance())[arg.key] === arg.value, { key, value })
    }

    // Theme: Dark is the third radio; then back to the Windows setting.
    await choose(2, 'themeSource', 'dark')
    check('choosing Dark is saved by the main process', true)
    // Put the theme back to what this run started with (the screenshot matrix sets light or dark first).
    const themeRadio = { system: 0, light: 1, dark: 2 }[before.themeSource]
    await choose(themeRadio, 'themeSource', before.themeSource)
    check('choosing the original theme again restores it', true)

    // Accent: the fourth radio is Folio orange, the fifth is the Windows accent.
    await choose(4, 'accentSource', 'system')
    check('choosing the Windows accent is saved', true)
    await choose(before.accentSource === 'system' ? 4 : 3, 'accentSource', before.accentSource)
    check('choosing the original accent again restores it', true)

    const after = await appearance()
    check('the Windows accent colour is still reported', /^#[0-9a-f]{6}$/i.test(after.accent) && after.accent === before.accent, after.accent)

    await closePrefs()
    check('closing the tab closes the settings', true)
  }
}
