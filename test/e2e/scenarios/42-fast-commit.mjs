// Committing to a page is quick and never blanks: Fill & Sign puts text, marks and signatures straight onto the open document
// (no reload; undo, redo and save still work), an edit repaints only the part of the page it touched (and that part matches a
// whole-page render), a burst of property changes is one undo step, and what was just committed stays on screen until the page
// that contains it has been drawn.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const STYLE = { color: '#000000', width: 2, opacity: 1, fontSize: 14 }

export default {
  name: 'Fast commit: in-place Fill & Sign, partial repaint, merged changes, no blank on commit',
  async run({ app, check, pdfs, work, openDoc }) {
    const target = join(work, 'fast-commit.pdf')
    copyFileSync(pdfs.report, target)
    let tab = await openDoc(target)
    await app.setViewport(1800, 1000, 1)

    const engineId = () => app.run((id) => window.__studio.workspace.getState().documents[id].engineId, tab)
    const pageText = (id = tab) =>
      app.run(async (tabId) => {
        const s = window.__studio
        const info = s.workspace.getState().documents[tabId]
        return (await s.engine.getPageText(info.engineId, 0)).map((line) => line.text).join('\n')
      }, id)
    const pictures = (id = tab) =>
      app.run(async (tabId) => {
        const s = window.__studio
        const info = s.workspace.getState().documents[tabId]
        return (await s.engine.getPageImages(info.engineId, 0)).filter((image) => image.tagged && !image.shape)
      }, id)
    const objectCount = () =>
      app.run(async (id) => {
        const s = window.__studio
        const info = s.workspace.getState().documents[id]
        return (await s.engine.getPageObjects(info.engineId, 0)).length
      }, tab)
    const undoDepth = () => app.run((id) => window.__studio.markup.getState().docs[id].undo.length, tab)
    const topKind = () => app.run((id) => window.__studio.markup.getState().docs[id].undo.at(-1)?.kind, tab)
    const undo = () => app.run((id) => window.__studio.edits.undo(id), tab)
    const redo = () => app.run((id) => window.__studio.edits.redo(id), tab)

    // --- Text goes onto the open document itself -----------------------------------------------------------------------------
    const idBefore = await engineId()
    const added = await app.run((a) => window.__studio.fillsign.addFillText(a.id, 0, { x: 100, y: 600, width: 200 }, 'Filled in place', a.style), { id: tab, style: STYLE })
    check('Fill & Sign text is added', added === true)
    check('it is added to the open document, not a rebuilt copy (the document id is the same)', (await engineId()) === idBefore)
    check('the page text now has it', (await pageText()).includes('Filled in place'))
    check('it is one history step of its own kind', (await topKind()) === 'live')
    await undo()
    check('Undo takes the text off again', !(await pageText()).includes('Filled in place'))
    check('and the document is still the same one', (await engineId()) === idBefore)
    await redo()
    check('Redo puts it back', (await pageText()).includes('Filled in place'))

    // --- A mark ----------------------------------------------------------------------------------------------------------------
    const objectsBefore = await objectCount()
    await app.run((a) => window.__studio.fillsign.addFillMark(a.id, 0, 'fs-check', { x: 350, y: 600 }, a.style), { id: tab, style: STYLE })
    check('a check mark adds one drawn shape', (await objectCount()) === objectsBefore + 1)
    await undo()
    check('Undo takes it off', (await objectCount()) === objectsBefore)
    await redo()
    check('Redo puts it back', (await objectCount()) === objectsBefore + 1)

    // --- A signature picture ---------------------------------------------------------------------------------------------------
    const dataUrl = await app.run(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 120
      canvas.height = 40
      const context = canvas.getContext('2d')
      context.strokeStyle = '#1b1a19'
      context.lineWidth = 4
      context.beginPath()
      context.moveTo(5, 30)
      context.bezierCurveTo(30, -10, 60, 50, 115, 8)
      context.stroke()
      return canvas.toDataURL('image/png')
    })
    const box = { x: 380, y: 680, width: 150, height: 50 }
    const signed = await app.run((a) => window.__studio.fillsign.addSignaturePicture(a.id, 0, a.box, a.url), { id: tab, box, url: dataUrl })
    check('a signature is added', signed === true)
    let found = await pictures()
    check('it is a picture on the page, marked as Fill & Sign’s own, in the box', found.length === 1 && Math.abs(found[0].x - box.x) < 3 && Math.abs(found[0].y - box.y) < 3 && Math.abs(found[0].width - box.width) < 3, JSON.stringify(found))
    check('and the document is still the same one', (await engineId()) === idBefore)
    await undo()
    check('Undo takes the signature off', (await pictures()).length === 0)
    await redo()
    check('Redo puts it back', (await pictures()).length === 1)

    // --- Saving and opening again keeps all of it ------------------------------------------------------------------------------
    const saved = await app.run((id) => window.__studio.edits.saveDocument(id), tab)
    check('the file saves', saved === true)
    await app.run((id) => window.__studio.actions.closeTab(id), tab)
    tab = await openDoc(target)
    check('reopened, the text is in the file', (await pageText()).includes('Filled in place'))
    found = await pictures()
    check('reopened, the signature is in the file and is still Fill & Sign’s own', found.length === 1 && Math.abs(found[0].x - box.x) < 3, JSON.stringify(found))
    const reopenedObjects = await objectCount()
    check('reopened, the check mark and the signature are both in the file as page objects', reopenedObjects === objectsBefore + 2, `${reopenedObjects} objects, ${objectsBefore} before the two were added`)

    // --- An edit repaints only its part, and that part matches a whole-page render -----------------------------------------------
    await app.sleep(800)
    await app.run(() => {
      const engine = window.__studio.engine
      window.__regions = 0
      window.__wholes = 0
      const region = engine.renderRegion.bind(engine)
      const whole = engine.renderPage.bind(engine)
      engine.renderRegion = (...args) => {
        window.__regions++
        return region(...args)
      }
      engine.renderPage = (...args) => {
        window.__wholes++
        return whole(...args)
      }
    })
    await app.run((id) => {
      const s = window.__studio
      const f = s.annotationFactory
      return s.edits.addAnnotation(id, 0, f.shape('rectangle', 0, f.rect(80, 540, 140, 70), { color: '#E81123', width: 3, opacity: 1, fontSize: 14 }))
    }, tab)
    await app.waitFor(() => window.__regions >= 1, null, { timeout: 8000 })
    await app.sleep(500)
    const counts = await app.run(() => ({ regions: window.__regions, wholes: window.__wholes }))
    check('adding a rectangle drew a part of the page, not the page', counts.regions >= 1 && counts.wholes === 0, JSON.stringify(counts))
    const match = await app.run(async (id) => {
      const s = window.__studio
      const info = s.workspace.getState().documents[id]
      const canvas = document.querySelector('[data-frame-layer]:not([aria-hidden="true"]) [data-view-rotation] canvas')
      const full = await s.engine.renderPage(info.engineId, 0, canvas.width, 0).promise
      const read = (source) => {
        const context = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')
        context.drawImage(source, 0, 0)
        return context.getImageData(0, 0, canvas.width, canvas.height).data
      }
      const a = read(canvas)
      const b = read(full)
      let differing = 0
      for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 8) differing++
      return { differing, pixels: canvas.width * canvas.height }
    }, tab)
    check('the page on screen matches a whole-page render (a few edge pixels at most)', match.differing < match.pixels * 0.0005, JSON.stringify(match))

    // --- A burst of changes to one annotation is one undo step -------------------------------------------------------------------
    const burst = await app.run(async (id) => {
      const s = window.__studio
      const f = s.annotationFactory
      const created = await s.edits.addAnnotation(id, 0, f.shape('rectangle', 0, f.rect(300, 540, 120, 60), { color: '#0078D4', width: 2, opacity: 1, fontSize: 14 }))
      const original = s.markup.getState().docs[id].pages[0].annotations.find((a) => a.id === created)
      let updates = 0
      const engine = s.engine
      const update = engine.updateAnnotation.bind(engine)
      engine.updateAnnotation = (...args) => {
        updates++
        return update(...args)
      }
      const depth = s.markup.getState().docs[id].undo.length
      const calls = []
      for (let i = 1; i <= 20; i++) calls.push(s.edits.changeAnnotation(id, 0, { ...original, opacity: 1 - i * 0.025 }))
      // The change shows at once, before the engine has it.
      const shown = s.markup.getState().docs[id].pages[0].annotations.find((a) => a.id === created).opacity
      await Promise.all(calls)
      const final = s.markup.getState().docs[id].pages[0].annotations.find((a) => a.id === created).opacity
      const added = s.markup.getState().docs[id].undo.length - depth
      engine.updateAnnotation = update
      return { id: created, updates, added, shown, final, originalOpacity: original.opacity }
    }, tab)
    check('twenty quick changes reach the engine a few times, not twenty', burst.updates >= 1 && burst.updates <= 3, JSON.stringify(burst))
    check('the newest change is on screen straight away', Math.abs(burst.shown - 0.5) < 0.02, JSON.stringify(burst))
    check('and it is the one the annotation ends with', Math.abs(burst.final - 0.5) < 0.03, JSON.stringify(burst))
    check('they are one undo step', burst.added === 1, JSON.stringify(burst))
    await undo()
    const restored = await app.run((a) => window.__studio.markup.getState().docs[a.tab].pages[0].annotations.find((x) => x.id === a.id)?.opacity, { tab, id: burst.id })
    check('one Undo puts the opacity back', typeof restored === 'number' && Math.abs(restored - burst.originalOpacity) < 0.02, String(restored))

    // --- Nothing blanks while a commit is on its way into the page -----------------------------------------------------------------
    // Watches every frame. A frame is blank when no stand-in is on the page and the part of the page it belongs to has no ink.
    await app.run(() => {
      window.__watch = (spec) => {
        const state = { frames: 0, blank: 0, armed: false, running: true, standIns: 0, ink: 0 }
        const frame = () => document.querySelector('[data-frame-layer]:not([aria-hidden="true"]) [data-view-rotation]')
        const inkIn = () => {
          const canvas = frame().querySelector('canvas')
          const k = canvas.width / 612
          const x = Math.round(spec.box.x * k)
          const y = Math.round(spec.box.y * k)
          const w = Math.round(spec.box.width * k)
          const h = Math.round(spec.box.height * k)
          const data = canvas.getContext('2d').getImageData(x, y, w, h).data
          let n = 0
          for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 700) n++
          return n
        }
        const standIns = () => {
          const root = frame()
          const shapes = [...root.querySelectorAll('svg')].filter((svg) => !svg.closest('[data-annotation-ui]') && svg.querySelector('rect, ellipse, polyline, polygon, line'))
          const editor = root.querySelector('textarea[aria-label="Text box"]')
          const text = spec.text ? [...root.querySelectorAll('div[aria-hidden="true"]')].filter((d) => d.textContent === spec.text) : []
          return shapes.length + (editor ? 1 : 0) + text.length
        }
        const tick = () => {
          if (!state.running) return
          state.frames++
          state.standIns = standIns()
          state.ink = inkIn()
          const fine = state.standIns > 0 || state.ink >= 12
          if (fine) state.armed = true
          else if (state.armed) state.blank++
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
        window.__watchState = state
      }
    })
    // Bring the bottom of the page to the middle of the view and say where on screen page points are.
    const where = (pt) =>
      app.run((p) => {
        const frame = document.querySelector('[data-frame-layer]:not([aria-hidden="true"]) [data-view-rotation]')
        const scroller = document.querySelector('[data-frame-layer]:not([aria-hidden="true"]) [role="region"][aria-label^="Document "]')
        const k = frame.getBoundingClientRect().width / 612
        const target = frame.offsetTop + 600 * k - scroller.clientHeight / 2
        scroller.scrollTop = Math.max(0, target)
        const r = frame.getBoundingClientRect()
        return { x: r.left + p.x * k, y: r.top + p.y * k }
      }, pt)

    // A rectangle drawn with the pointer.
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { mode: 'comment', tool: 'rectangle', leftPanel: null }), tab)
    await app.sleep(400)
    // On clean paper: the rectangles added above are further left.
    const from = await where({ x: 440, y: 540 })
    const to = await where({ x: 560, y: 610 })
    await app.run((spec) => window.__watch(spec), { box: { x: 432, y: 530, width: 140, height: 90 } })
    await app.drag(from.x, from.y, to.x, to.y)
    await app.sleep(1800)
    let watched = await app.run(() => {
      window.__watchState.running = false
      return window.__watchState
    })
    check('the frames were watched', watched.frames > 20 && watched.armed, JSON.stringify(watched))
    check('a drawn rectangle never blanks between letting go and the page having it', watched.blank === 0, JSON.stringify(watched))
    check('and its stand-in is gone once the page has it, which shows it', watched.standIns === 0 && watched.ink >= 12, JSON.stringify(watched))

    // Text typed with Fill & Sign.
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { mode: 'fillsign', tool: 'fs-text', leftPanel: null }), tab)
    await app.sleep(400)
    const textAt = await where({ x: 110, y: 650 })
    const awayAt = await where({ x: 300, y: 755 })
    await app.run((spec) => window.__watch(spec), { box: { x: 100, y: 636, width: 220, height: 40 }, text: 'Typed in Fill and Sign' })
    await app.click(textAt.x, textAt.y)
    await app.waitFor(() => !!document.querySelector('textarea[aria-label="Text box"]'), null, { timeout: 5000 })
    await app.type('Typed in Fill and Sign')
    await app.click(awayAt.x, awayAt.y)
    await app.sleep(1800)
    watched = await app.run(() => {
      window.__watchState.running = false
      return window.__watchState
    })
    check('typed Fill & Sign text never blanks between the box closing and the page having it', watched.blank === 0 && watched.armed, JSON.stringify(watched))
    check('and its stand-in is gone once the page has it, which shows it', watched.standIns === 0 && watched.ink >= 12, JSON.stringify(watched))
    check('the text is in the page', (await pageText()).includes('Typed in Fill and Sign'))
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { mode: 'view', tool: 'select' }), tab)

    // --- Moving a signature: its box never vanishes or springs back, and Undo and Redo move the picture -------------------------------
    const signatureAt = async () => (await pictures())[0]
    const startPicture = await signatureAt()
    const grab = await where({ x: startPicture.x + startPicture.width / 2, y: startPicture.y + startPicture.height / 2 })
    const drop = await where({ x: startPicture.x + startPicture.width / 2 - 90, y: startPicture.y + startPicture.height / 2 - 70 })
    await app.run(() => {
      // The widest picture box on the page is the signature's (the check mark's is small).
      const state = { frames: 0, positions: [], armed: false, missing: 0, running: true }
      const find = () => {
        const root = document.querySelector('[data-frame-layer]:not([aria-hidden="true"]) [data-view-rotation]')
        const boxes = [...root.querySelectorAll('[data-image-box][title]')].map((el) => el.getBoundingClientRect()).sort((a, b) => b.width - a.width)
        return boxes[0]
      }
      const tick = () => {
        if (!state.running) return
        state.frames++
        const box = find()
        if (box) {
          state.armed = true
          state.positions.push([Math.round(box.left), Math.round(box.top)])
        } else if (state.armed) state.missing++
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      window.__boxWatch = state
    })
    await app.drag(grab.x, grab.y, drop.x, drop.y)
    await app.sleep(1500)
    const boxes = await app.run(() => {
      window.__boxWatch.running = false
      return window.__boxWatch
    })
    const startBox = boxes.positions[0]
    const endBox = boxes.positions[boxes.positions.length - 1]
    const arrived = boxes.positions.findIndex(([x, y]) => Math.abs(x - endBox[0]) <= 3 && Math.abs(y - endBox[1]) <= 3)
    const sprang = boxes.positions.slice(arrived).filter(([x, y]) => Math.abs(x - startBox[0]) <= 3 && Math.abs(y - startBox[1]) <= 3).length
    check('the box moved with the pointer', Math.abs(endBox[0] - startBox[0]) > 40 && boxes.frames > 20, JSON.stringify({ startBox, endBox, frames: boxes.frames }))
    check('moving a signature never takes its box away', boxes.missing === 0, JSON.stringify({ missing: boxes.missing, frames: boxes.frames }))
    check('and the box never springs back to where it was once it has arrived', sprang === 0, JSON.stringify({ sprang, arrived, startBox, endBox }))
    const movedPicture = await signatureAt()
    check('the picture is in the new place in the document', Math.abs(movedPicture.x - (startPicture.x - 90)) < 12 && Math.abs(movedPicture.y - (startPicture.y - 70)) < 12, JSON.stringify({ startPicture, movedPicture }))
    check('it is one history step, and the document is the same one', (await topKind()) === 'picture')
    await undo()
    const backPicture = await signatureAt()
    check('Undo puts the picture back', Math.abs(backPicture.x - startPicture.x) < 3 && Math.abs(backPicture.y - startPicture.y) < 3, JSON.stringify(backPicture))
    await redo()
    const againPicture = await signatureAt()
    check('Redo moves it again', Math.abs(againPicture.x - movedPicture.x) < 3 && Math.abs(againPicture.y - movedPicture.y) < 3, JSON.stringify(againPicture))

    // --- The engine lets go of a page it has not used for a few seconds; edits made in place must survive that -----------------------
    await app.run((a) => window.__studio.fillsign.addFillText(a.id, 0, { x: 100, y: 700, width: 200 }, 'Survives the page cache', a.style), { id: tab, style: STYLE })
    await app.sleep(7500)
    await undo()
    check('Undo works on a page the engine had let go of', !(await pageText()).includes('Survives the page cache'))
    await redo()
    check('and so does Redo', (await pageText()).includes('Survives the page cache'))
    await app.sleep(7500)
    await app.run((id) => window.__studio.edits.saveDocument(id), tab)
    await app.run((id) => window.__studio.actions.closeTab(id), tab)
    tab = await openDoc(target)
    check('saved after the engine let the page go, the text is in the file', (await pageText()).includes('Survives the page cache'))
    await app.clearViewport()
  }
}
