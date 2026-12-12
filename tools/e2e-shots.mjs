// Takes the screenshot matrix: dark and light, at 100, 125 and 150 percent display scaling.
//
//   pnpm test:e2e:shots                 into test/e2e/shots/<theme>-<scale>/
//
// Each combination is a full run of the scenarios (so it is also a check that nothing breaks in that setup).
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)

const themes = ['dark', 'light']
const scales = ['1', '1.25', '1.5']
let failed = 0
for (const theme of themes) {
  for (const scale of scales) {
    const out = join('test', 'e2e', 'shots', `${theme}-${scale.replace('.', '_')}`)
    console.log(`\n=== ${theme} ${scale}x -> ${out}`)
    const result = spawnSync(process.execPath, [resolve(here, '../test/e2e/run.mjs'), '--theme', theme, '--scale', scale, '--shots', out], {
      stdio: 'inherit',
      cwd: resolve(here, '..')
    })
    if (result.status !== 0) failed++
  }
}
console.log(failed === 0 ? '\nAll combinations passed.' : `\n${failed} combination(s) had failures.`)
process.exit(failed === 0 ? 0 : 1)
