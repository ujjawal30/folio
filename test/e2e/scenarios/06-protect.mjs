// Password protection: protect, save, check the file on disk is encrypted, reopen it through the password prompt.
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Protect with a password, save, reopen with the password',
  async run({ app, check, pdfs, work, openDoc }) {
    const copy = join(work, 'protect-copy.pdf')
    copyFileSync(pdfs.notes, copy)
    const tabId = await openDoc(copy)

    const outcome = await app.run(
      (id) => window.__studio.security.protectTab(id, { userPassword: 'open-me', ownerPassword: 'owner-1', permissions: 3900 }),
      tabId
    )
    check('protecting the document succeeds', outcome?.ok === true, JSON.stringify(outcome))

    const saved = await app.run((id) => window.__studio.edits.saveDocument(id), tabId)
    check('the protected file saves', saved === true)
    const onDisk = readFileSync(copy).toString('latin1')
    check('the file on disk is encrypted', onDisk.includes('/Encrypt'))

    await app.run((id) => window.__studio.actions.closeTab(id), tabId)
    await app.run((file) => {
      window.__pendingOpen = window.__studio.actions.openPaths([file])
    }, copy)
    await app.waitFor(() => !!window.__studio.workspace.getState().passwordRequest)
    check('opening it asks for a password', true)

    await app.run(() => {
      const state = window.__studio.workspace.getState()
      state.passwordRequest.resolve('open-me')
      state.setPasswordRequest(null)
    })
    await app.run(() => window.__pendingOpen)
    const encrypted = await app.waitFor(() => {
      const state = window.__studio.workspace.getState()
      const info = state.documents[state.activeTabId]
      return info && info.pageCount > 0 ? !!info.security?.encrypted : null
    })
    check('with the right password it opens and reports as protected', encrypted === true, String(encrypted))
  }
}
