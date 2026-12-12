// True redaction: find text, mark it, apply, and check the text is really gone from the document.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Redact: find, mark, apply, text is gone',
  async run({ app, check, pdfs, work, openDoc }) {
    const copy = join(work, 'redact-copy.pdf')
    copyFileSync(pdfs.secret, copy)
    const tabId = await openDoc(copy)

    const find = () =>
      app.run(
        (id) => window.__studio.redaction.findTargets(id, { kind: 'text', text: 'SECRET-4417', matchCase: true }, () => {}, () => false).then((result) => result.targets.length),
        tabId
      )

    const found = await find()
    check('the account number is found once', found === 1, String(found))

    const marked = await app.run(async (id) => {
      const result = await window.__studio.redaction.findTargets(id, { kind: 'text', text: 'SECRET-4417', matchCase: true }, () => {}, () => false)
      return window.__studio.redaction.markTargets(id, result.targets)
    }, tabId)
    check('marking it adds a redaction mark', marked === 1, String(marked))

    const marks = await app.run((id) => window.__studio.security.redactionMarks(id).length, tabId)
    check('the mark is listed, ready to apply', marks === 1, String(marks))

    const outcome = await app.run((id) => window.__studio.security.applyRedactionsTab(id), tabId)
    check('applying the redaction succeeds', outcome?.ok === true, JSON.stringify(outcome))

    const left = await find()
    check('the text can no longer be found in the document', left === 0, String(left))
  }
}
