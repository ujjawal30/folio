// What the user is told when an update step fails (src/main/updateMessages.ts). The module has no Electron imports,
// so Node runs it directly:  node test/unit/update-messages.mjs   (or `pnpm test:unit`)
import { describeFailure } from '../../src/main/updateMessages.ts'

let failed = 0
const expect = (name, actual, wanted) => {
  const ok = actual === wanted
  if (!ok) failed++
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n          got:    ${actual}\n          wanted: ${wanted}`}`)
}
const raw = (text) => new Error(text)

console.log('Update failure messages')
const CHECK_NET = 'Folio couldn’t reach the update server. Check your internet connection and try again.'
const DOWNLOAD_NET = 'Folio couldn’t download the update. Check your internet connection and try again.'
for (const text of ['getaddrinfo ENOTFOUND github.com', 'connect ECONNREFUSED 127.0.0.1:443', 'net::ERR_INTERNET_DISCONNECTED', 'read ECONNRESET', 'connect ETIMEDOUT', 'getaddrinfo EAI_AGAIN']) {
  expect(`check, ${text}`, describeFailure(raw(text), 'check'), CHECK_NET)
  expect(`download, ${text}`, describeFailure(raw(text), 'download'), DOWNLOAD_NET)
}
expect('check, missing latest.yml', describeFailure(raw('Cannot find latest.yml in the latest release artifacts'), 'check'), 'Folio couldn’t find update information. Try again later.')
expect('check, HTTP 404', describeFailure(raw('HttpError: 404 Not Found'), 'check'), 'Folio couldn’t find update information. Try again later.')
expect('check, no releases yet', describeFailure(raw('No published versions on GitHub'), 'check'), 'Folio couldn’t find update information. Try again later.')
expect('download, 404', describeFailure(raw('Cannot download "x", status 404: Not Found'), 'download'), 'Folio couldn’t download the update because the file wasn’t found. Try again later.')
expect('download, checksum', describeFailure(raw('sha512 checksum mismatch, expected a, got b'), 'download'), 'Folio discarded the downloaded update because it didn’t pass its integrity check. Try again later.')
expect('download, disk full', describeFailure(raw('ENOSPC: no space left on device'), 'download'), 'Folio couldn’t save the update because the disk is full.')
expect('check, unknown', describeFailure(raw('boom'), 'check'), 'Folio couldn’t check for updates. Try again later.')
expect('download, unknown', describeFailure(raw('boom'), 'download'), 'Folio couldn’t download the update. Try again later.')
expect('a non-Error value is handled', describeFailure('ENOTFOUND', 'check'), CHECK_NET)
expect('a checksum problem during a check is not reported as an integrity failure', describeFailure(raw('sha512 checksum mismatch'), 'check'), 'Folio couldn’t check for updates. Try again later.')
expect('the raw error text never reaches the user', /boom|stack|at /.test(describeFailure(raw('boom at C:\\secret\\path'), 'download')) ? 'leaked' : 'clean', 'clean')

console.log(failed === 0 ? '\nAll passed' : `\n${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
