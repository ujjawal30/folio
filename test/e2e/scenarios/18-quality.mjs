// Quality (phase R9): every control can be named by a screen reader, the main regions are landmarks or toolbars, and the speed
// budgets hold: start-up paints under 2 s, a tab switch under 100 ms, page 1 of a 200-page file shows under 1 s.
import { createRequire } from 'node:module'
import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { projectRoot } from '../lib/app.mjs'

const require = createRequire(join(projectRoot, 'package.json'))

/** What a screen reader would say for each visible control of the active tab and the title bar that has no name. */
const audit = () =>
  window.__audit ??
  (window.__audit = () => {
    const visible = (el) => {
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return false
      for (let node = el; node; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.visibility === 'hidden' || style.display === 'none' || node.getAttribute('aria-hidden') === 'true') return false
      }
      return true
    }
    const nameOf = (el) => {
      const labelled = el.getAttribute('aria-labelledby')
      if (labelled && labelled.split(' ').some((id) => document.getElementById(id)?.textContent.trim())) return true
      if (el.getAttribute('aria-label')?.trim() || el.getAttribute('title')?.trim()) return true
      if (el.textContent.trim()) return true
      if (el.querySelector('img[alt]:not([alt=""])')) return true
      if (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent.trim()) return true
      if (el.closest('label')?.textContent.trim()) return true
      if (el.placeholder?.trim()) return true
      return false
    }
    const bad = []
    for (const el of document.querySelectorAll('button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], input:not([type="hidden"]), select, textarea, a[href]')) {
      if (!visible(el) || nameOf(el)) continue
      bad.push(`${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''}.${String(el.className).split(' ').pop()} in ${el.closest('[data-frame],[aria-label],[role="toolbar"],nav,aside')?.getAttribute('aria-label') ?? el.closest('[data-frame]')?.getAttribute('data-frame') ?? 'page'}`)
    }
    return bad
  })

export default {
  name: 'Quality: accessible names, landmarks, speed',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const copy = (name, source) => {
      const target = join(work, name)
      copyFileSync(source, target)
      return target
    }
    const unnamed = async (where) => {
      await app.run(audit)
      const bad = await app.run(() => window.__audit())
      check(`${where}: every visible control has a name`, bad.length === 0, [...new Set(bad)].join('\n'))
    }

    await app.run(() => { const b = document.createElement('button'); b.id = '__probe'; b.style.cssText = 'position:fixed;left:0;top:0;width:20px;height:20px'; document.body.appendChild(b) })
    await app.run(audit)
    check('the audit itself notices a button with no name', (await app.run(() => window.__audit())).length === 1)
    await app.run(() => document.getElementById('__probe').remove())

    // --- Names ---------------------------------------------------------------------------------------------------------------------------------------
    await app.run(() => window.__studio.workspace.getState().showHome())
    await app.sleep(400)
    await unnamed('Home')

    const tab = await openDoc(copy('quality-report.pdf', pdfs.report))
    await app.sleep(500)
    const modes = ['read', 'annotate', 'edit', 'forms', 'pages', 'protect', 'convert']
    for (const mode of modes) {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { workbench: a.mode, mode: 'none' }), { tab, mode })
      await app.sleep(250)
      await unnamed(`the ${mode} mode`)
    }
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { workbench: 'read', inspectorOpen: true }), { tab })
    await app.sleep(300)
    await unnamed('the Inspector')
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { inspectorOpen: false }), { tab })

    await app.run(() => window.__studio.commands.runCommand('file.preferences'))
    await app.waitFor(() => !!document.querySelector('[data-frame="settings"]'))
    for (const id of ['appearance', 'viewing', 'units', 'tools', 'files', 'shortcuts', 'trust', 'about']) {
      await app.run((section) => document.querySelector(`[data-frame="settings"] [data-section="${section}"]`).click(), id)
      await app.sleep(200)
      await unnamed(`Settings, ${id}`)
    }
    await app.run(() => { const s = window.__studio.workspace.getState(); s.closeTab(s.tabs.find((t) => t.kind === 'settings').id) })

    for (const toolId of ['compress', 'combine', 'create-pdf']) {
      await app.run((id) => { window.__studio.workspace.getState().showHome(); window.__studio.actions.launchTool(id) }, toolId)
      await app.waitFor(() => window.__studio.workspace.getState().tabs.find((t) => t.id === window.__studio.workspace.getState().activeTabId)?.kind === 'toolpage')
      await app.sleep(300)
      await unnamed(`the ${toolId} page`)
      await app.run(() => { const s = window.__studio.workspace.getState(); s.closeTab(s.activeTabId) })
    }
    await app.run((id) => window.__studio.workspace.getState().setActiveTab(id), tab)

    // --- The Navigator's panels share one header: the title at the left, its actions, then Close at the right -----------------------------
    const headers = []
    for (const panel of ['pages', 'bookmarks', 'comments', 'search']) {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { rightPanel: a.panel }), { tab, panel })
      await app.sleep(350)
      headers.push(await app.run((a) => {
        const layer = document.querySelector('[data-frame-layer]:not([aria-hidden="true"])')
        const h2 = [...layer.querySelectorAll('h2')].find((el) => el.closest('[aria-label="Navigator"], aside, [data-frame="navigator"]') !== null && /^(Pages|Bookmarks|Comments|Search results)$/.test(el.textContent.trim()))
        const row = h2?.parentElement
        const buttons = row ? [...row.querySelectorAll(':scope > button, :scope > span button, :scope > div button')] : []
        const rect = row?.getBoundingClientRect()
        const close = buttons.at(-1)
        return { panel: a.panel, title: h2?.textContent.trim() ?? null, height: rect ? Math.round(rect.height) : null, lastIsClose: /^Close /.test(close?.getAttribute('aria-label') ?? ''), titleFirst: row ? row.firstElementChild === h2 || (row.firstElementChild === h2.previousElementSibling && row.firstElementChild.matches('span[aria-hidden="true"]') && !!row.firstElementChild.querySelector('svg')) : false }
      }, { panel }))
    }
    check('the Pages, Bookmarks, Comments and Search panels each have an icon and a title at the left and Close as the last button', headers.every((h) => h.title && h.titleFirst && h.lastIsClose), JSON.stringify(headers))
    check('and their headers are the same height', new Set(headers.map((h) => h.height)).size === 1, JSON.stringify(headers.map((h) => h.height)))
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { rightPanel: null }), { tab })

    // --- Regions ------------------------------------------------------------------------------------------------------------------------------
    const regions = await app.run(() => ({
      main: document.querySelectorAll('main').length,
      tablist: !!document.querySelector('header [role="tablist"]'),
      modes: !!document.querySelector('[role="tablist"][aria-label="Modes"]'),
      toolbar: !!document.querySelector('[role="toolbar"][aria-label$="tools"]'),
      status: !!document.querySelector('[role="toolbar"][aria-label="Document status"]'),
      navigator: !!document.querySelector('[aria-label="Navigator"]'),
      pages: !!document.querySelector('[role="region"][aria-label]'),
      live: !!document.querySelector('[aria-live]')
    }))
    check('the window has one main area, a tab list, the modes, a toolbar of tools, the status bar and the Navigator', regions.main === 1 && regions.tablist && regions.modes && regions.toolbar && regions.status && regions.navigator, JSON.stringify(regions))
    check('toasts are announced (a live region) and the pages are a named region', regions.live && regions.pages, JSON.stringify(regions))

    // --- Speed --------------------------------------------------------------------------------------------------------------------------------
    // Home is on screen at the `folio:first-frame` mark. A cold start (no compiled code cached yet) is the slow one: most of it is the
    // window compiling the bundle. The target is 2 s; the guard below is looser so a slow machine or a virus scanner does not fail the
    // run, and the figure is printed so it can be watched.
    const home = await app.run(() => Math.round(performance.getEntriesByType('mark').find((m) => m.name === 'folio:first-frame')?.startTime ?? -1))
    console.log(`    cold start: Home on screen at ${home} ms (target 2000)`)
    check('start-up: Home is on screen within 6 s on a cold start', home > 0 && home < 6000, `${home} ms`)
    await app.reload()
    await app.sleep(400)
    const warm = await app.run(() => Math.round(performance.getEntriesByType('mark').find((m) => m.name === 'folio:first-frame')?.startTime ?? -1))
    console.log(`    warm start: Home on screen ${warm} ms`)
    check('start-up: Home is on screen in under 2 s once the code is compiled (a reload)', warm > 0 && warm < 2000, `${warm} ms`)

    const second = await openDoc(copy('quality-invoice.pdf', pdfs.invoice))
    const third = await openDoc(copy('quality-notes.pdf', pdfs.notes))
    const ids = [tab, second, third]
    const times = []
    for (let round = 0; round < 6; round++) {
      const ms = await app.run(async (id) => {
        const t0 = performance.now()
        window.__studio.workspace.getState().setActiveTab(id)
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        return performance.now() - t0
      }, ids[round % 3])
      times.push(ms)
    }
    times.sort((a, b) => a - b)
    const median = Math.round(times[Math.floor(times.length / 2)])
    check('a tab switch takes under 100 ms (median of 6)', median < 100, `${median} ms (${times.map((t) => Math.round(t)).join(', ')})`)

    // A 200-page file: page 1 appears in under a second.
    const { PDFDocument, StandardFonts } = require('pdf-lib')
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (let i = 0; i < 200; i++) doc.addPage([612, 792]).drawText(`Page ${i + 1} of the long file`, { x: 60, y: 700, size: 24, font })
    const long = join(work, 'quality-200.pdf')
    writeFileSync(long, await doc.save())
    const ms = await app.run(async (path) => {
      const t0 = performance.now()
      await window.__studio.actions.openPaths([path])
      const layer = () => document.querySelector('[data-frame-layer]:not([aria-hidden="true"])')
      while (!layer()?.querySelector('canvas')) {
        if (performance.now() - t0 > 15000) return -1
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      return performance.now() - t0
    }, long)
    check('a 200-page file shows its first page in under 1 s', ms > 0 && ms < 1000, `${Math.round(ms)} ms`)
    await shot('quality-long-file')

    for (const id of [...ids]) await app.run((i) => window.__studio.actions.closeTab(i), id)
    await app.run(() => { const s = window.__studio.workspace.getState(); s.closeTab(s.activeTabId) })
  }
}
