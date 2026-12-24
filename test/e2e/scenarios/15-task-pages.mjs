// Task pages (phase R6): the landing page of a tool opened with no file, and the six wizards. Driven through their own
// buttons, plus the landing page, the recent-file picker and the drop handling.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const WIZARDS = [
  ['combine', 'Combine files'],
  ['create-pdf', 'Create a PDF'],
  ['convert-to-pdf', 'Convert to PDF'],
  ['scan-ocr', 'Scan and recognize text'],
  ['prepare-form', 'Prepare a form'],
  ['compare', 'Compare files']
]

export default {
  name: 'Task pages: landing, wizards, recent files, drop',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const copy = (name, source) => {
      const target = join(work, name)
      copyFileSync(source, target)
      return target
    }
    const layer = '[data-frame-layer]:not([aria-hidden="true"])'
    const state = () =>
      app.run(() => {
        const s = window.__studio.workspace.getState()
        return { kinds: s.tabs.map((tab) => tab.kind), docs: s.tabs.filter((tab) => tab.kind === 'document').length, active: s.tabs.find((tab) => tab.id === s.activeTabId)?.kind, pages: s.documents[s.activeTabId]?.pageCount ?? null }
      })
    const clickText = (text, scope = layer) =>
      app.run(
        (a) => {
          const button = [...document.querySelectorAll(`${a.scope} button`)].find((b) => b.textContent.trim() === a.text && !b.disabled)
          if (!button) throw new Error(`No enabled button "${a.text}"`)
          button.click()
        },
        { text, scope }
      )
    const clickTab = (label) => app.run((a) => [...document.querySelectorAll(`${a.scope} [role="tab"]`)].find((t) => t.textContent.trim() === a.label).click(), { label, scope: layer })
    const buttonState = (text) => app.run((a) => { const b = [...document.querySelectorAll(`${a.scope} button`)].find((x) => x.textContent.trim() === a.text); return b ? (b.disabled ? 'disabled' : 'enabled') : 'missing' }, { text, scope: layer })
    const open = async (toolId) => {
      await app.run((id) => window.__studio.actions.launchTool(id), toolId)
      await app.waitFor(() => window.__studio.workspace.getState().tabs.find((t) => t.id === window.__studio.workspace.getState().activeTabId)?.kind === 'toolpage')
      // The page is loaded the first time it is shown, so wait for it rather than for a fixed time.
      await app.waitFor((l) => !!document.querySelector(`${l} [data-frame="task-page"]`), layer, { timeout: 20000 })
      await app.sleep(150)
    }
    const closePage = async () => {
      await clickText('Close')
      await app.waitFor(() => window.__studio.workspace.getState().tabs.find((t) => t.id === window.__studio.workspace.getState().activeTabId)?.kind !== 'toolpage')
    }

    // --- A tool that works on a document, opened with no document ------------------------------------------------------------------
    await open('compress')
    const landing = await app.run((s) => ({ page: !!document.querySelector(`${s} [data-frame="task-page"]`), zone: !!document.querySelector(`${s} [data-frame="drop-zone"]`), select: [...document.querySelectorAll(`${s} button`)].some((b) => b.textContent.trim() === 'Choose a file') }), layer)
    check('the landing page is a task page with a drop target and a Choose a file button', landing.page && landing.zone && landing.select, JSON.stringify(landing))
    const body = await app.run((s) => document.querySelector(`${s} [data-frame="task-page"]`).textContent, layer)
    check('it names the tool, says what it does and what it offers', /Reduce file size/.test(body) && /Reduce/i.test(body) && /What you can do here/.test(body), body.slice(0, 200))
    await shot('task-landing')
    await app.run((id) => window.__studio.workspace.getState().closeTab(window.__studio.workspace.getState().activeTabId), null)

    // A recent file picks the file and the tool opens on it.
    const recentFile = copy('task-recent.pdf', pdfs.notes)
    const first = await openDoc(recentFile)
    await app.run((id) => window.__studio.actions.closeTab(id), first)
    await open('compress')
    await app.waitFor((s) => !!document.querySelector(`${s} [data-recent]`), layer)
    const shown = await app.run((s) => [...document.querySelectorAll(`${s} [data-recent]`)].map((el) => el.getAttribute('data-recent')), layer)
    check('files opened lately are offered on the landing page', shown.some((path) => /task-recent\.pdf$/i.test(path)), shown.join())
    await app.run((s) => [...document.querySelectorAll(`${s} [data-recent]`)].find((el) => /task-recent\.pdf$/i.test(el.getAttribute('data-recent'))).click(), layer)
    await app.waitFor(() => { const s = window.__studio.workspace.getState(); const v = s.views[s.activeTabId]; return !!v && v.leftPanel === 'compress' })
    const after = await state()
    check('picking one opens it with the tool on it, and the landing page is gone', after.active === 'document' && !after.kinds.includes('toolpage'), JSON.stringify(after))
    await app.run((id) => window.__studio.workspace.getState().patchView(window.__studio.workspace.getState().activeTabId, { leftPanel: null }))
    await app.run(() => { const s = window.__studio.workspace.getState(); window.__studio.actions.closeTab(s.activeTabId) })

    // A drop on the page is taken by the page, not by the window (which would open the file as a document).
    await open('compress')
    await app.run((s) => {
      const data = new DataTransfer()
      data.items.add(new File(['not a pdf'], 'notes.txt', { type: 'text/plain' }))
      document.querySelector(`${s} [data-frame="drop-zone"]`).dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
    }, layer)
    const notice = await app.waitFor(() => window.__studio.workspace.getState().notices.map((n) => n.text).find((t) => /Only PDF files/.test(t)))
    check('a dropped file that is not a PDF is refused by the page itself', /can be used here/.test(notice), notice)
    await app.run(() => { const s = window.__studio.workspace.getState(); s.closeTab(s.activeTabId) })

    // --- The six wizards open, fit and close -------------------------------------------------------------------------------------------------------
    for (const [id, title] of WIZARDS) {
      await open(id)
      const info = await app.run((s) => {
        const page = document.querySelector(`${s} [data-frame="task-page"]`)
        const scroller = page?.lastElementChild
        return { title: page?.textContent.includes(s) ?? null, hasPage: !!page, sideways: scroller ? scroller.scrollWidth > scroller.clientWidth + 1 : false, text: (page ?? document.querySelector(s)).textContent }
      }, layer)
      check(`${title}: the page opens with its title`, info.text.includes(title), info.text.slice(0, 120))
      check(`${title}: it is a task page and nothing spills sideways`, info.hasPage && !info.sideways, JSON.stringify({ hasPage: info.hasPage, sideways: info.sideways }))
      await shot(`task-${id}`)
      await closePage()
    }
    check('the pages close with their Close button, leaving no tab behind', !(await state()).kinds.includes('toolpage'))

    // --- Doing the tasks through the pages ------------------------------------------------------------------------------------------------------------------
    // Create a PDF > Blank page > Create: a new one-page document.
    await open('create-pdf')
    await clickTab('Blank page')
    await app.sleep(200)
    await clickText('Create')
    await app.waitFor(() => { const s = window.__studio.workspace.getState(); return s.documents[s.activeTabId]?.pageCount === 1 })
    check('Create a PDF > Blank page > Create makes a one-page document and closes the page', !(await state()).kinds.includes('toolpage'))
    await app.run(() => { const s = window.__studio.workspace.getState(); window.__studio.actions.closeTab(s.activeTabId) })

    // Prepare a form > Start from blank page > Create form: a new document in form mode.
    await open('prepare-form')
    await clickTab('Start from a blank page')
    await app.sleep(200)
    await clickText('Create form')
    await app.waitFor(() => { const s = window.__studio.workspace.getState(); const v = s.views[s.activeTabId]; return !!v && v.mode === 'form' })
    check('Prepare a form > blank page > Create form opens a document in form mode', true)
    await app.run(() => { const s = window.__studio.workspace.getState(); window.__studio.actions.closeTab(s.activeTabId) })

    // Combine > Add open files > Combine: report (3 pages) and invoice (2) make one document of 5.
    await openDoc(copy('task-a.pdf', pdfs.report))
    await openDoc(copy('task-b.pdf', pdfs.invoice))
    // From Home, so the page starts empty (from a document it would start with that document in the list).
    await app.run(() => window.__studio.workspace.getState().showHome())
    await open('combine')
    check('Combine starts with nothing and offers the open files', (await buttonState('Combine')) === 'disabled' && (await buttonState('Add open files')) === 'enabled')
    await clickText('Add open files')
    await app.waitFor((s) => [...document.querySelectorAll(`${s} *`)].filter((el) => el.children.length === 0 && /^\d+ pages?$/.test(el.textContent.trim())).length >= 2, layer, { timeout: 20000 })
    check('both files are read and their page counts shown', true)
    await shot('task-combine-filled')
    const docsBefore = (await state()).docs
    await clickText('Combine')
    await app.waitFor((n) => window.__studio.workspace.getState().tabs.filter((t) => t.kind === 'document').length === n + 1, docsBefore, { timeout: 30000 })
    const combined = await state()
    check('Combine makes a new document with all five pages', combined.pages === 5, JSON.stringify(combined))

    // Compare and Scan wait for their files (and Compare pre-seeds when launched from an open document).
    await app.run(() => window.__studio.workspace.getState().showHome())
    await open('compare')
    check('Compare waits until both files are chosen', (await buttonState('Compare')) === 'disabled')
    await closePage()
    const seededTab = await openDoc(copy('compare-seed.pdf', pdfs.notes))
    await open('compare')
    const compareText = await app.run((s) => document.querySelector(`${s} [data-frame="task-page"]`).textContent, layer)
    check('Compare pre-seeds the open document as Old file', /compare-seed\.pdf/.test(compareText), compareText.slice(0, 200))
    await closePage()
    await app.run((id) => window.__studio.actions.closeTab(id), seededTab)

    await app.run(() => window.__studio.workspace.getState().showHome())
    await open('convert-to-pdf')
    const convertText = await app.run((s) => document.querySelector(`${s} [data-frame="task-page"]`).textContent, layer)
    check('Convert to PDF has its own distinct wizard heading', /Convert files to PDF/.test(convertText), convertText.slice(0, 200))
    await closePage()

    await app.run(() => window.__studio.workspace.getState().showHome())
    await open('scan-ocr')
    check('Scan & OCR waits until a file is chosen', (await buttonState('Recognize text')) === 'disabled')
    await closePage()
  }
}
