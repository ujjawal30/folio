// Auto-update: what the window does with the updater's status. The main process really reports 'unavailable' in a test
// run (nothing to update), so statuses are pushed through the test-only hook; the install itself is only counted.
// Covers: the About page in each phase, the title-bar button, the toast, the restart sheet (Later / Restart now),
// the unsaved-changes question before a restart, the "check at start-up" switch, and a reload while an update waits.
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { projectRoot } from '../lib/app.mjs'

export default {
  name: 'Updates: status on About, restart prompt, unsaved-changes question',
  async run({ app, check, pdfs, work, openDoc }) {
    const packageVersion = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')).version
    const push = (patch) => app.run((p) => window.api.testSetUpdateStatus(p), patch)
    const installs = () => app.run(() => window.api.testUpdateInstalls())
    const clickIn = (selector, text) =>
      app.run(
        (a) => {
          const el = [...document.querySelectorAll(a.selector)].find((b) => (!a.text || b.textContent.trim() === a.text) && !b.disabled)
          if (!el) throw new Error(`No enabled "${a.text}" in ${a.selector}`)
          el.click()
        },
        { selector, text }
      )
    const titleButton = () => app.run(() => document.querySelector('header [data-update-button]')?.getAttribute('aria-label') ?? null)
    const sheetText = () => app.run(() => document.querySelector('[role="dialog"]')?.textContent ?? '')
    const aboutText = () => app.run(() => document.querySelector('[data-updates]')?.textContent ?? '')
    const toasts = () => app.run(() => [...document.querySelectorAll('[aria-live="polite"]')].map((el) => el.textContent).join(' '))

    // --- A test run has nothing to update ---------------------------------------------------------------------------------------------------
    const first = await app.run(() => window.api.getUpdateStatus())
    check('a test run reports the updater as unavailable, with the running version', first.phase === 'unavailable' && first.current === packageVersion, JSON.stringify(first))
    check('the renderer knows the version from the app itself (package.json)', (await app.run(() => window.api.appVersion)) === packageVersion)
    check('Check for updates is disabled when updates are unavailable', (await app.run(() => window.__studio.commands.getCommand('help.checkForUpdates').enabled())) === false)
    check('no Update button before anything is downloaded', (await titleButton()) === null)

    await app.run(() => window.__studio.preferencesStore.openSettings('about'))
    await app.waitFor(() => !!document.querySelector('[data-section-body="about"] [data-updates]'))
    check('About shows the version', new RegExp(`Version ${packageVersion.replace(/\./g, '\\.')}`).test(await app.run(() => document.querySelector('[data-section-body="about"]').textContent)))
    check('About says why updates are unavailable, and its Check button is disabled', /switched off in test runs/.test(await aboutText()) && (await app.run(() => document.querySelector('[data-update-check]').disabled)) === true)

    // --- Idle, checking, up to date ---------------------------------------------------------------------------------------------------------
    await push({ phase: 'idle', autoCheck: true })
    await app.waitFor(() => /Not checked yet/.test(document.querySelector('[data-updates]')?.textContent ?? ''))
    check('idle says nothing has been checked yet, with an enabled Check button',(await app.run(() => document.querySelector('[data-update-check]').disabled)) === false)
    await push({ phase: 'checking' })
    await app.waitFor(() => /Checking for updates/.test(document.querySelector('[data-updates]')?.textContent ?? ''))
    check('while checking, the Check button is disabled', (await app.run(() => document.querySelector('[data-update-check]').disabled)) === true)
    await push({ phase: 'idle', upToDate: true, checkedAt: Date.now() })
    await app.waitFor(() => /up to date/.test(document.querySelector('[data-updates]')?.textContent ?? ''))
    check('up to date is said, with when it was checked', /Checked/.test(await aboutText()))
    await push({ phase: 'error', message: 'Folio could not reach the update server. Check your internet connection and try again.' })
    await app.waitFor(() => /could not reach the update server/.test(document.querySelector('[data-updates]')?.textContent ?? ''))
    check('a failed manual check shows the reason, and Check is available again', (await app.run(() => document.querySelector('[data-update-check]').disabled)) === false)

    // --- Failures, through the updater's own failure path (main's failed() + describeFailure) --------------------------------------------------
    const fail = (stage, manual, text) => app.run((a) => window.api.testUpdateFail(a.stage, a.manual, a.text), { stage, manual, text })
    const aboutHas = (pattern) => app.waitFor((source) => new RegExp(source).test(document.querySelector('[data-updates]')?.textContent ?? ''), pattern.source)
    const phase = () => app.run(() => document.querySelector('[data-updates]')?.getAttribute('data-update-phase'))
    await fail('check', true, 'getaddrinfo ENOTFOUND github.com')
    await aboutHas(/couldn’t reach the update server/)
    check('a manual check with no network says Folio couldn’t reach the update server', (await phase()) === 'error')
    await fail('download', true, 'net::ERR_INTERNET_DISCONNECTED')
    await aboutHas(/couldn’t download the update. Check your internet connection/)
    check('a manual download with no network says it couldn’t download the update (not "check")', !/couldn’t check/.test(await aboutText()))
    await fail('download', true, 'sha512 checksum mismatch, expected abc, got def')
    await aboutHas(/discarded the downloaded update because it didn’t pass its integrity check/)
    check('a corrupt download says it was discarded after the integrity check', (await phase()) === 'error')
    await fail('download', true, 'ENOSPC: no space left on device')
    await aboutHas(/disk is full/)
    check('a full disk says Folio couldn’t save the update', true)
    await fail('download', true, 'Cannot download "http://x/Folio-9.9.9-setup.exe", status 404: Not Found')
    await aboutHas(/because the file wasn’t found/)
    check('a missing installer says the file wasn’t found', true)
    await fail('check', true, 'Cannot find latest.yml in the latest release artifacts')
    await aboutHas(/couldn’t find update information/)
    check('a missing latest.yml says Folio couldn’t find update information', true)
    await fail('download', true, 'something odd')
    await aboutHas(/couldn’t download the update. Try again later/)
    check('an unknown download error gets the plain download message, not the raw text', !/something odd/.test(await aboutText()))
    await fail('check', true, 'something odd')
    await aboutHas(/couldn’t check for updates. Try again later/)
    check('an unknown check error gets the plain check message, not the raw text', !/something odd/.test(await aboutText()))

    // A check Folio ran by itself fails quietly: no toast, no red error, but About says what failed rather than "Not checked yet".
    await fail('check', false, 'getaddrinfo ENOTFOUND github.com')
    await aboutHas(/couldn’t check for updates when it started. Choose Check for updates to try again/)
    check('a quiet start-up check failure says so in About, not "Not checked yet"', !/Not checked yet/.test(await aboutText()) && (await phase()) === 'idle')
    check('and shows no toast', !/couldn’t/.test(await toasts()))
    check('and the Check button is ready to try again', (await app.run(() => document.querySelector('[data-update-check]').disabled)) === false)
    await fail('download', false, 'net::ERR_INTERNET_DISCONNECTED')
    await aboutHas(/couldn’t download the update when it started. Choose Check for updates to try again/)
    check('a quiet start-up download failure says the download failed', (await phase()) === 'idle' && !/couldn’t/.test(await toasts()))
    await push({ phase: 'idle', quietFailure: null })
    await aboutHas(/Not checked yet/)
    check('with no failure recorded, About goes back to "Not checked yet"', true)

    // --- Downloading (quiet: nothing in the title bar) --------------------------------------------------------------------------------------
    await push({ phase: 'downloading', version: '9.9.9', percent: 40, upToDate: false })
    await app.waitFor(() => /Downloading Folio 9\.9\.9… 40%/.test(document.querySelector('[data-updates]')?.textContent ?? ''))
    check('About shows the download with its progress bar', await app.run(() => !!document.querySelector('[data-updates] [role="progressbar"]')))
    check('a download in progress puts nothing in the title bar and shows no toast', (await titleButton()) === null && !/ready to install/.test(await toasts()))

    // --- Ready: toast, title-bar button, sheet ----------------------------------------------------------------------------------------------
    await push({ phase: 'ready', version: '9.9.9', notes: 'Faster opening\n• Fixes a crash when printing' })
    await app.waitFor(() => !!document.querySelector('header [data-update-button]'))
    check('the title bar gets an Update button naming the version', /9\.9\.9/.test((await titleButton()) ?? ''), String(await titleButton()))
    check('one toast says the update is ready and offers Restart to update', /Folio 9\.9\.9 is ready to install/.test(await toasts()) && /Restart to update/.test(await toasts()))
    await push({ phase: 'ready', version: '9.9.9' })
    await app.sleep(300)
    check('the same version is not announced twice', ((await toasts()).match(/ready to install/g) ?? []).length === 1)
    await clickIn('[aria-live="polite"] button', 'Restart to update')
    await app.waitFor(() => /Update ready/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    const sheet = await sheetText()
    check('the toast opens the Update ready sheet with the version, the running version and the notes', /Folio 9\.9\.9 is downloaded/.test(sheet) && new RegExp(`You’re on ${packageVersion.replace(/\./g, '\\.')}`).test(sheet) && /Faster opening/.test(sheet) && /Fixes a crash when printing/.test(sheet), sheet.slice(0, 300))
    check('the sheet says Later installs on close, and that unsaved files are asked about', /installs the update when you close it/.test(sheet) && /unsaved changes/.test(sheet))
    await clickIn('[role="dialog"] button', 'Later')
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))
    check('Later closes the sheet and installs nothing', (await installs()) === 0)
    check('the Update button stays after Later', (await titleButton()) !== null)
    await app.run(() => document.querySelector('header [data-update-button]').click())
    await app.waitFor(() => /Update ready/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    check('the Update button reopens the sheet', true)
    await clickIn('[role="dialog"] button', 'Later')
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))

    await app.run(() => window.__studio.preferencesStore.openSettings('about'))
    await app.waitFor(() => !!document.querySelector('[data-update-open]'))
    check('About offers Restart to update… instead of Check once an update is ready', await app.run(() => !document.querySelector('[data-update-check]')))

    // --- Restart now with nothing unsaved ---------------------------------------------------------------------------------------------------
    await app.run(() => document.querySelector('[data-update-open]').click())
    await app.waitFor(() => /Update ready/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    await clickIn('[role="dialog"] button', 'Restart now')
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))
    check('Restart now with nothing unsaved asks nothing and requests the install once', (await installs()) === 1, String(await installs()))
    await app.sleep(8300)
    check('the Restart button comes back if the app is still running after a few seconds', (await app.run(() => window.__studio.updatesStore.useUpdates.getState().restarting)) === false)

    // --- Restart now with an unsaved document -----------------------------------------------------------------------------------------------
    const target = join(work, 'update-doc.pdf')
    copyFileSync(pdfs.notes, target)
    const tab = await openDoc(target)
    await app.run((id) => window.__studio.markup.getState().patch(id, { dirty: true }), tab)
    await app.run(() => window.__studio.updatesStore.openUpdateSheet())
    await app.waitFor(() => /Update ready/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))
    await clickIn('[role="dialog"] button', 'Restart now')
    await app.waitFor(() => /Save changes\?/.test(document.querySelector('[role="alertdialog"]')?.textContent ?? ''))
    check('with unsaved changes, Restart now first asks Save changes?', true)
    check('and has not requested an install yet', (await installs()) === 1)
    await clickIn('[role="alertdialog"] button', 'Cancel')
    await app.waitFor(() => !document.querySelector('[role="alertdialog"]'))
    await app.sleep(300)
    check('Cancel leaves the app running, the update waiting, and the sheet open', (await installs()) === 1 && /Update ready/.test(await sheetText()))
    check('and Restart now is usable again', (await app.run(() => window.__studio.updatesStore.useUpdates.getState().restarting)) === false)
    await clickIn('[role="dialog"] button', 'Restart now')
    await app.waitFor(() => /Save changes\?/.test(document.querySelector('[role="alertdialog"]')?.textContent ?? ''))
    await clickIn('[role="alertdialog"] button', "Don’t save")
    await app.waitFor(async () => (await window.api.testUpdateInstalls()) === 2)
    check("Don't save goes on to the install request", (await installs()) === 2)
    await app.waitFor(() => !document.querySelector('[role="dialog"]'))
    await app.run((id) => window.__studio.markup.getState().patch(id, { dirty: false }), tab)
    await app.run((id) => window.__studio.actions.closeTab(id), tab)

    // --- The start-up check switch ----------------------------------------------------------------------------------------------------------
    await push({ phase: 'idle', autoCheck: true })
    await app.run(() => window.__studio.preferencesStore.openSettings('about'))
    await app.waitFor(() => !!document.querySelector('[data-update-check]'))
    const box = () => app.run(() => document.querySelector('[data-updates] input[type="checkbox"]').checked)
    check('the start-up switch is on by default', (await box()) === true)
    await app.run(() => document.querySelector('[data-updates] input[type="checkbox"]').click())
    await app.waitFor(() => document.querySelector('[data-updates] input[type="checkbox"]').checked === false)
    check('turning it off reaches the main process', (await app.run(() => window.api.getUpdateStatus())).autoCheck === false)
    check('and the status line does not repeat the switch', !/Automatic update checks|each time it starts/.test(await aboutText()))
    await app.run(() => document.querySelector('[data-updates] input[type="checkbox"]').click())
    await app.waitFor(() => document.querySelector('[data-updates] input[type="checkbox"]').checked === true)
    check('turning it back on works', (await app.run(() => window.api.getUpdateStatus())).autoCheck === true)

    // --- A reload while an update waits -----------------------------------------------------------------------------------------------------
    await push({ phase: 'ready', version: '9.9.9' })
    await app.reload()
    await app.waitFor(() => !!document.querySelector('header [data-update-button]'), null, { timeout: 30000 })
    check('after a reload the waiting update still shows in the title bar', /9\.9\.9/.test((await titleButton()) ?? ''))
    await push({ phase: 'unavailable', message: 'Updates are switched off in test runs.' })
    await app.waitFor(() => !document.querySelector('header [data-update-button]'))
    check('the button goes away when there is no update', true)
  }
}
