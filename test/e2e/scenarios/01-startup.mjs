export default {
  name: 'Start-up and Home',
  async run({ app, check, shot }) {
    const state = await app.run(() => {
      const workspace = window.__studio.workspace.getState()
      return {
        tabs: workspace.tabs.map((tab) => tab.kind),
        v2Marker: !!document.querySelector('[data-shell="v2"]'),
        density: document.documentElement.dataset.density,
        controlHeight: getComputedStyle(document.documentElement).getPropertyValue('--folio-control-height').trim(),
        search: !!document.querySelector('input[aria-label="Search your files and tools"]'),
        homeTab: !!document.querySelector('[role="tab"][aria-label="Home"]'),
        openFile: [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === 'Open file')
      }
    })
    check('only the Home tab is open', state.tabs.length === 1 && state.tabs[0] === 'home', JSON.stringify(state.tabs))
    check('the window shell is showing', state.v2Marker, JSON.stringify(state))
    check('density starts comfortable and the CSS tokens are defined', state.density === 'comfortable' && state.controlHeight === '32px', `${state.density} ${state.controlHeight}`)
    check('Home shows the search box and the Open file button', state.search && state.openFile)
    check('the Home tab is in the tab strip', state.homeTab)

    // The three Home tabs switch the section the rest of the app can send you to.
    for (const [label, section] of [['Starred', 'starred'], ['Tools', 'tools'], ['Files', 'recent']]) {
      await app.run((text) => [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent.startsWith(text)).click(), label)
      await app.sleep(150)
      const current = await app.run(() => window.__studio.workspace.getState().homeSection)
      check(`Home tab "${label}" sets the section to ${section}`, current === section, current)
    }
    await app.sleep(500) // let the tab underline finish moving
    await shot('home')
  }
}
