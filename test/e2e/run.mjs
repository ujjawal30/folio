// UI scenario runner: launches the built app once, runs each scenario in test/ui/scenarios in order, prints
// PASS/FAIL lines and exits non-zero if anything failed.
//
//   pnpm build && pnpm test:e2e                 run everything
//   pnpm test:e2e -- --only tabs,view           run only scenarios whose file name contains one of these
//   pnpm test:e2e -- --shots test/e2e/shots/now also save a screenshot per scenario that asks for one
//   pnpm test:e2e -- --theme light --scale 1.5  run in the light theme at 150% display scaling (0 = the machine's own)
//
// The app is started with FOLIO_TEST=1 (which exposes window.__studio) and a temporary user-data directory,
// so a run never touches your real recent files or settings.
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchApp, projectRoot } from './lib/app.mjs'
import { makeTestPdfs } from './lib/pdfs.mjs'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback
}
const only = option('only', '')
  .split(',')
  .filter(Boolean)
const shotsDir = option('shots', '')
const port = Number(option('port', '9444'))
const scale = Number(option('scale', '0'))
const theme = option('theme', '')

if (!existsSync(join(projectRoot, 'out', 'main', 'index.js'))) {
  console.error('There is no build in out/. Run `pnpm build` first.')
  process.exit(2)
}

let passed = 0
let failed = 0
const failures = []
/** Records one check. `detail` is printed only when it fails. */
function check(name, ok, detail = '') {
  if (ok) passed++
  else {
    failed++
    failures.push(name)
  }
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n          ${String(detail).split('\n').join('\n          ')}`}`)
}

const work = mkdtempSync(join(tmpdir(), 'folio-ui-'))
const pdfs = await makeTestPdfs(join(work, 'pdfs'))
const app = await launchApp({ userDataDir: join(work, 'user-data'), port, scale, theme })

const scenarioDir = resolve(projectRoot, 'test/e2e/scenarios')
const files = readdirSync(scenarioDir)
  .filter((name) => name.endsWith('.mjs'))
  .sort()
  .filter((name) => only.length === 0 || only.some((word) => name.includes(word)))

try {
  console.log(`Folio UI tests, ${files.length} scenario${files.length === 1 ? '' : 's'}`)
  for (const file of files) {
    const scenario = (await import(pathToFileURL(join(scenarioDir, file)).href)).default
    console.log(`\n${scenario.name}`)
    // Every scenario starts from the same place: only the Home tab, on Recent, with the kit specimen closed and comfortable density.
    // (A scenario that throws half way never reaches its own clean-up, and would otherwise break every scenario after it.)
    await app.run(() => {
      window.__studio.uiSpecimen?.useSpecimen.setState({ open: false })
      document.documentElement.setAttribute('data-density', 'comfortable')
      const state = window.__studio.workspace.getState()
      for (const notice of state.notices) state.dismissNotice(notice.id)
      for (const tab of state.tabs) if (tab.kind !== 'home') window.__studio.actions.closeTab(tab.id)
      window.__studio.workspace.getState().showHome('recent')
    })
    const context = {
      app,
      pdfs,
      work,
      check,
      /** Opens a PDF and resolves to its tab id once it is the active, loaded document with its view on screen. */
      async openDoc(path) {
        await app.run(async (file) => {
          await window.__studio.actions.openPaths([file])
        }, path)
        const tabId = await app.waitFor((file) => {
          const state = window.__studio.workspace.getState()
          const info = state.documents[state.activeTabId]
          const same = (a, b) => a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()
          return info && info.pageCount > 0 && same(info.path, file) ? state.activeTabId : null
        }, path)
        // The document view is loaded the first time it is shown, so wait for it to be on screen before handing the tab back.
        await app.waitFor((id) => !!document.querySelector(`[data-frame-layer="${id}"] [data-frame="status-bar"]`), tabId, { timeout: 20000 })
        await app.sleep(400)
        return tabId
      },
      /** Saves a screenshot when `--shots` was given. */
      async shot(name) {
        if (shotsDir) await app.screenshot(join(resolve(projectRoot, shotsDir), `${name}.png`))
      }
    }
    try {
      await scenario.run(context)
    } catch (error) {
      check(`${scenario.name}: ran without throwing`, false, error?.stack ?? String(error))
    }
    // A readout of the page's memory after each scenario, so a leak shows as a climbing figure (only with --memory).
    if (args.includes('--memory')) {
      const mb = await app.run(() => Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576)).catch(() => -1)
      const tabs = await app.run(() => window.__studio.workspace.getState().tabs.length).catch(() => -1)
      console.log(`    memory after "${scenario.name.slice(0, 40)}": heap ${mb} MB, ${tabs} tabs open`)
    }
  }
  const unexpected = app.errors.filter((text) => !/ResizeObserver loop/.test(text))
  console.log('\nPage errors during the run')
  check('no uncaught exceptions or console errors', unexpected.length === 0, unexpected.slice(0, 5).join('\n'))
} finally {
  await app.close()
  await new Promise((done) => setTimeout(done, 600))
  try {
    rmSync(work, { recursive: true, force: true })
  } catch {
    // A file may still be held by the closing app; the OS temp cleaner takes it.
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) console.log(`Failed:\n  ${failures.join('\n  ')}`)
process.exit(failed > 0 ? 1 : 0)
