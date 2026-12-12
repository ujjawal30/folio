// Annotate, undo/redo, save, reopen: the round trip that every mode of the redesigned toolbar ends in.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Annotate, undo, redo, save and reopen',
  async run({ app, check, pdfs, work, openDoc }) {
    const copy = join(work, 'annotate-copy.pdf')
    copyFileSync(pdfs.invoice, copy)
    const tabId = await openDoc(copy)

    // Reads every page's markup and reports how many annotations there are and whether the file is marked changed.
    const state = () =>
      app.run(async (id) => {
        const studio = window.__studio
        await studio.markupFns.loadAllMarkup(id)
        const doc = studio.markup.getState().docs[id]
        return { total: studio.markupFns.allAnnotations(doc).length, dirty: !!doc?.dirty }
      }, tabId)

    const before = await state()
    check('the invoice starts with no annotations and no changes', before.total === 0 && !before.dirty, JSON.stringify(before))

    await app.run(async (id) => {
      const studio = window.__studio
      const factory = studio.annotationFactory
      const style = { color: '#E81123', width: 2, opacity: 1, fontSize: 14 }
      await studio.edits.addAnnotation(id, 0, factory.shape('rectangle', 0, factory.rect(100, 100, 120, 60), style))
    }, tabId)
    let now = await state()
    check('adding a rectangle gives one annotation and marks the file changed', now.total === 1 && now.dirty, JSON.stringify(now))

    await app.run((id) => window.__studio.edits.undo(id), tabId)
    now = await state()
    check('Undo removes it', now.total === 0, JSON.stringify(now))
    await app.run((id) => window.__studio.edits.redo(id), tabId)
    now = await state()
    check('Redo puts it back', now.total === 1, JSON.stringify(now))

    const saved = await app.run((id) => window.__studio.edits.saveDocument(id), tabId)
    now = await state()
    check('Save writes the file and clears the changed mark', saved === true && !now.dirty, JSON.stringify({ saved, ...now }))

    // Close it and open the saved file again: the rectangle must still be there.
    await app.run((id) => window.__studio.actions.closeTab(id), tabId)
    const again = await openDoc(copy)
    await app.run((id) => window.__studio.markupFns.loadAllMarkup(id), again)
    const reopened = await app.run((id) => {
      const studio = window.__studio
      return studio.markupFns.allAnnotations(studio.markup.getState().docs[id]).length
    }, again)
    check('the saved file reopens with the rectangle', reopened === 1, String(reopened))
  }
}
