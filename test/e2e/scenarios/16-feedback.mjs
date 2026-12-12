// Dialogs and feedback (phase R7): the Activity centre, Undo on destructive toasts, the error sheet, and the dialogs that moved onto
// the Sheet. The Activity button, its store, Undo toasts, the error sheet and the dialogs.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Feedback: activity centre, undo toasts, error sheet, sheets',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const pageCount = () =>
      app.run(() => {
        const s = window.__studio.workspace.getState()
        return s.documents[s.activeTabId]?.pageCount ?? null
      })
    const clickIn = (selector, text) =>
      app.run(
        (a) => {
          const el = [...document.querySelectorAll(a.selector)].find((b) => b.textContent.trim() === a.text && !b.disabled)
          if (!el) throw new Error(`No enabled "${a.text}" in ${a.selector}`)
          el.click()
        },
        { selector, text }
      )
    const dialogText = () => app.run(() => document.querySelector('[role="dialog"]')?.textContent ?? '')

    // --- Undo on a destructive toast ------------------------------------------------------------------------------------------------------
    const target = join(work, 'feedback.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const before = await pageCount()
    await app.run((id) => window.__studio.pages.deletePages(id, [1]), tab)
    await app.waitFor((n) => { const s = window.__studio.workspace.getState(); return s.documents[s.activeTabId]?.pageCount === n }, before - 1)
    const texts = await app.run(() => window.__studio.workspace.getState().notices.map((n) => n.text))
    const hasUndo = await app.run(() => [...document.querySelectorAll('[aria-live] button')].some((b) => b.textContent.trim() === 'Undo'))
    check('deleting a page says so, with an Undo button', texts.some((t) => /Deleted 1 page/.test(t)) && hasUndo, texts.join())
    await clickIn('[aria-live] button', 'Undo')
    await app.waitFor((n) => { const s = window.__studio.workspace.getState(); return s.documents[s.activeTabId]?.pageCount === n }, before)
    check('Undo on the toast brings the page back', (await pageCount()) === before)
    await app.run(() => { const s = window.__studio.workspace.getState(); s.notices.forEach((n) => s.dismissNotice(n.id)) })

    // --- Activity: the store, then the button (v2) ------------------------------------------------------------------------------------
    await app.run(() => {
      window.__job = window.__studio.activityStore.startJob('Testing the activity list', { cancellable: true })
      window.__job.update(0.4, 'step 2 of 5')
    })
    const running = await app.run(() => window.__studio.activityStore.useActivity.getState().jobs.filter((j) => j.status === 'running').length)
    check('a started job is running in the activity store', running === 1)
    check('the Activity button shows that one job is running', (await app.run(() => document.querySelector('[data-activity-running]')?.getAttribute('data-activity-running'))) === '1')
    await app.run(() => document.querySelector('button[aria-label="Activity"]').click())
    await app.waitFor(() => !!document.querySelector('[data-frame="activity"]'))
    const row = await app.run(() => {
      const r = document.querySelector('[data-frame="activity"] [data-job]')
      return r ? { text: r.textContent, bar: !!r.querySelector('[role="progressbar"]'), cancel: [...r.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Cancel') } : null
    })
    check('its row shows the name, what it is on, a progress bar and Cancel', !!row && /Testing the activity list/.test(row.text) && /step 2 of 5/.test(row.text) && row.bar && row.cancel, JSON.stringify(row))
    await app.sleep(450)
    await shot('activity-running')
    await clickIn('[data-frame="activity"] button', 'Cancel')
    check('Cancel asks the work to stop', await app.run(() => window.__job.isCancelled()))
    await app.run(() => window.__job.cancelled())
    await app.waitFor(() => document.querySelector('[data-frame="activity"] [data-job]')?.getAttribute('data-status') === 'cancelled')
    check('the row then reads cancelled', true)
    await app.run(() => { const j = window.__studio.activityStore.startJob('Another job'); j.fail('Ran out of memory') })
    await app.waitFor(() => !!document.querySelector('[data-frame="activity"] [data-job][data-status="failed"]'))
    const failedText = await app.run(() => document.querySelector('[data-job][data-status="failed"]').textContent)
    check('a failed job gives its reason', /Ran out of memory/.test(failedText), failedText)
    await clickIn('[data-frame="activity"] button', 'Clear finished')
    await app.waitFor(() => !document.querySelector('[data-frame="activity"] [data-job]'))
    check('Clear finished empties the list', true)
    await app.sleep(450)
    await shot('activity-empty')
    await app.run(() => document.querySelector('button[aria-label="Activity"]').click())
    await app.waitFor(() => !document.querySelector('[data-frame="activity"]'))
    // A real long task: reducing the size reports into the list and ends.
    await app.run(() => window.__studio.activityStore.useActivity.setState({ jobs: [], unseen: 0 }))
    await app.run((id) => window.__studio.compress.compressTab(id, { level: 'balanced' }).catch(() => undefined), tab)
    const real = await app.run(() => window.__studio.activityStore.useActivity.getState().jobs.map((j) => `${j.status}:${j.label}`))
    check('a real long task (reduce size) is recorded as a job that ends', real.length === 1 && /^(done|failed):Reducing the size of /.test(real[0]), real.join())

    // --- Error sheet ---------------------------------------------------------------------------------------------------------------------------------
    await app.run(() => {
      window.__retried = false
      window.__studio.errorsStore.failWithSheet('Could not save thing.pdf', new Error('EBUSY: resource busy or locked'), [{ label: 'Try again', run: () => { window.__retried = true } }])
    })
    await app.waitFor(() => !!document.querySelector('[data-frame="error-sheet"]'))
    const sheet = await dialogText()
    check('the error sheet names the likely reason in plain words', /Another program is using this file/.test(sheet) && /Could not save thing\.pdf/.test(sheet), sheet)
    check('the raw message is kept back until Details is opened', !/EBUSY/.test(sheet))
    await clickIn('[role="dialog"] button', 'Show details')
    await app.waitFor(() => /EBUSY/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    check('Details shows the raw message', true)
    await app.sleep(450)
    await shot('error-sheet')
    await clickIn('[role="dialog"] button', 'Try again')
    await app.waitFor(() => !document.querySelector('[data-frame="error-sheet"]'))
    check('Try again closes the sheet and runs the action', await app.run(() => window.__retried))
    // A file that cannot be read gets the sheet from the real open path.
    await app.run(() => window.__studio.actions.openFiles([{ path: '', name: 'broken.pdf', data: new Uint8Array([1, 2, 3, 4]) }]))
    await app.waitFor(() => !!document.querySelector('[data-frame="error-sheet"]'))
    check('a file that will not open gets the error sheet naming it', /Couldn’t open broken\.pdf/.test(await dialogText()))
    await clickIn('[role="dialog"] button', 'Close')
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))

    // --- Dialogs on the Sheet -----------------------------------------------------------------------------------------------------------------
    await app.run((id) => window.__studio.workspace.getState().setPropertiesTab(id), tab)
    await app.waitFor(() => /Document properties/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    const props = await dialogText()
    check('Document properties opens on the sheet with its rows', /File name/.test(props) && /feedback\.pdf/.test(props) && /Pages/.test(props), props.slice(0, 120))
    await clickIn('[role="dialog"] button', 'Close')
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))
    check('and closes with Close', true)

    // Password: a form, Open disabled until something is typed, submit hands back the password.
    await app.run(() => {
      window.__asked = new Promise((resolve) => window.__studio.workspace.getState().setPasswordRequest({ name: 'locked.pdf', retry: false, resolve }))
    })
    await app.waitFor(() => !!document.querySelector('[role="dialog"] input[type="password"]'))
    const form = await app.run(() => ({ form: !!document.querySelector('[role="dialog"] form'), open: [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Open')?.disabled }))
    check('the password sheet is a form, with Open disabled until something is typed', form.form && form.open === true, JSON.stringify(form))
    await app.run(() => {
      const input = document.querySelector('[role="dialog"] input[type="password"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'secret')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await app.waitFor(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Open')?.disabled === false)
    await app.run(() => document.querySelector('[role="dialog"] form').requestSubmit())
    check('submitting the form hands back the password', (await app.run(() => window.__asked)) === 'secret')
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))

    // Unsaved changes: Save, Don't save, Cancel.
    await app.run((id) => {
      window.__closing = new Promise((resolve) => window.__studio.edits.useClosePrompt.setState({ prompt: { tabIds: [id], resolve } }))
    }, tab)
    await app.waitFor(() => /Save changes\?/.test(document.querySelector('[role="alertdialog"]')?.textContent ?? ''))
    const labels = await app.run(() => [...document.querySelectorAll('[role="alertdialog"] button')].map((b) => b.textContent.trim()))
    check("Save changes? offers Save, Don't save and Cancel", ['Save', "Don’t save", 'Cancel'].every((l) => labels.includes(l)), labels.join())
    await app.sleep(450)
    await shot('unsaved-sheet')
    await clickIn('[role="alertdialog"] button', 'Cancel')
    check('Cancel answers cancel', (await app.run(() => window.__closing)) === 'cancel')
    await app.waitFor(() => !document.querySelector('[role="alertdialog"]'))
    await app.run((id) => window.__studio.actions.closeTab(id), tab)
  }
}
