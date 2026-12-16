// How Folio runs its built-in PowerShell scripts (src/main/powershell.ts). Windows PCs ship with the
// execution policy set to Restricted, which refuses every .ps1 file, so the scripts must run with the
// policy lifted, and a policy that still blocks them must be reported as such.
//   node test/unit/powershell.mjs   (or `pnpm test:unit`)
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { POWERSHELL, POWERSHELL_BLOCKED, powershellArgs, powershellFailure } from '../../src/main/powershell.ts'

let failed = 0
const expect = (name, actual, wanted) => {
  const ok = actual === wanted
  if (!ok) failed++
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n          got:    ${actual}\n          wanted: ${wanted}`}`)
}

console.log('PowerShell arguments')
expect('policy is lifted', powershellArgs('a.ps1', []).join(' '), '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File a.ps1')
expect('STA goes before -File', powershellArgs('a.ps1', ['-Out', 'x'], true).join(' '), '-NoProfile -NonInteractive -ExecutionPolicy Bypass -STA -File a.ps1 -Out x')

console.log('PowerShell failure messages')
const FALLBACK = 'Folio couldn’t convert the file (error 1).'
const blocked = [
  'File C:\\Temp\\office.ps1 cannot be loaded because running scripts is disabled on this system.',
  'File C:\\Temp\\office.ps1 cannot be loaded. The file is not digitally signed.',
  'office.ps1 : ... + FullyQualifiedErrorId : UnauthorizedAccess',
  'FullyQualifiedErrorId : PSSecurityException'
]
for (const text of blocked) expect(`blocked: ${text.slice(0, 50)}`, powershellFailure(text, FALLBACK), POWERSHELL_BLOCKED)
expect('empty stderr keeps the fallback', powershellFailure('  \n', FALLBACK), FALLBACK)
expect('other errors add their first line', powershellFailure('\nThe term foo is not recognized\nmore', FALLBACK), `${FALLBACK} (The term foo is not recognized)`)

// A real PowerShell: a script file under a Restricted policy fails the way a default Windows PC does,
// the message is recognised, and the arguments Folio uses run the same file.
console.log('Real Windows PowerShell')
if (process.platform !== 'win32') {
  console.log('  SKIP  not Windows')
} else {
  const dir = mkdtempSync(join(tmpdir(), 'folio-ps-test-'))
  try {
    const script = join(dir, 'hello.ps1')
    writeFileSync(script, '\uFEFFparam([string]$Name)\r\nWrite-Output "hello $Name"\r\n', 'utf8')
    const run = (args) => spawnSync(POWERSHELL, args, { encoding: 'utf8', windowsHide: true })
    const restricted = run(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Restricted', '-File', script, '-Name', 'x'])
    expect('Restricted refuses the script', restricted.status !== 0 ? 'refused' : 'ran', 'refused')
    expect('and the refusal is recognised', powershellFailure(restricted.stderr, FALLBACK), POWERSHELL_BLOCKED)
    const lifted = run(powershellArgs(script, ['-Name', 'world']))
    expect('Folio’s arguments run it', `${lifted.status} ${lifted.stdout.trim()}`, '0 hello world')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

console.log(failed === 0 ? '\nAll passed' : `\n${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
