// The one entry point for every test.
//
//   pnpm test                          unit, then integration, then e2e (needs `pnpm build` first)
//   pnpm test -- --suite unit,integration      only these suites
//   pnpm test -- --bail                stop at the first suite that fails
//   pnpm test -- --only tabs,view      anything else is handed to the e2e runner (see test/e2e/run.mjs)
//
// Suites, cheapest first:
//   unit         every test/unit/*.mjs         plain Node, no app, no tools
//   integration  every test/integration/*.mjs  plain Node plus real tools (OpenSSL) and a local HTTP server
//   e2e          test/e2e/run.mjs              drives the built app (out/) over the DevTools protocol; Windows only
//
// A test file is a Node script that prints `PASS  name` / `FAIL  name` lines and exits non-zero on failure.
// Drop a new .mjs file into test/unit or test/integration and it runs here with no other change.
// The exit code is 0 only when every selected suite passed and each one ran at least one check.
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const inCI = process.env.GITHUB_ACTIONS === 'true'

const filesIn = (dir) =>
  existsSync(join(here, dir))
    ? readdirSync(join(here, dir))
        .filter((name) => name.endsWith('.mjs'))
        .sort()
        .map((name) => join(here, dir, name))
    : []

const SUITES = {
  unit: { label: 'Unit', files: () => filesIn('unit') },
  integration: { label: 'Integration', files: () => filesIn('integration') },
  e2e: { label: 'End-to-end', files: () => [join(here, 'e2e', 'run.mjs')], prepare: checkBuild }
}

// --- Arguments ----------------------------------------------------------------
const argv = process.argv.slice(2)
let names = Object.keys(SUITES)
let bail = false
const passthrough = []
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--suite') names = (argv[++i] ?? '').split(',').filter(Boolean)
  else if (argv[i] === '--bail') bail = true
  else if (argv[i] !== '--') passthrough.push(argv[i]) // pnpm may forward its own `--`
}
const unknown = names.filter((name) => !SUITES[name])
if (unknown.length > 0 || names.length === 0) {
  console.error(`Unknown suite${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ') || '(none given)'}. Choose from: ${Object.keys(SUITES).join(', ')}.`)
  process.exit(2)
}
if (passthrough.length > 0 && !names.includes('e2e')) {
  console.error(`Not understood without the e2e suite: ${passthrough.join(' ')}`)
  process.exit(2)
}

/** The e2e suite runs whatever is in out/, so say so loudly when out/ is older than the source. */
function checkBuild() {
  const built = join(root, 'out', 'main', 'index.js')
  if (!existsSync(built)) return 'There is no build in out/. Run `pnpm build` first.'
  const builtAt = statSync(built).mtimeMs
  let newest = { at: 0, path: '' }
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else {
        const at = statSync(path).mtimeMs
        if (at > newest.at) newest = { at, path }
      }
    }
  }
  walk(join(root, 'src'))
  if (newest.at > builtAt) console.warn(`WARNING: out/ is older than ${newest.path.slice(root.length + 1)}. The e2e suite tests the last build, not the current source. Run \`pnpm build\`.`)
  return null
}

/** Runs one script, echoing its output as it arrives and counting its PASS / FAIL / SKIP lines. */
function runScript(file, extraArgs) {
  return new Promise((done) => {
    const counts = { pass: 0, fail: 0, skip: 0 }
    const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', file, ...extraArgs], { cwd: root, stdio: ['inherit', 'pipe', 'pipe'] })
    let pending = ''
    const count = (line) => {
      const match = /^\s*(PASS|FAIL|SKIP)\b/.exec(line)
      if (match) counts[match[1].toLowerCase()]++
    }
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk)
      const lines = (pending + chunk.toString()).split(/\r?\n/)
      pending = lines.pop() ?? ''
      lines.forEach(count)
    })
    child.stderr.on('data', (chunk) => process.stderr.write(chunk))
    child.on('error', (error) => {
      console.error(`Could not start ${file}: ${error.message}`)
      done({ code: 1, counts })
    })
    child.on('close', (code) => {
      count(pending)
      done({ code: code ?? 1, counts })
    })
  })
}

// --- Run ------------------------------------------------------------------------
const results = []
for (const name of names) {
  const suite = SUITES[name]
  const files = suite.files()
  const started = Date.now()
  if (inCI) console.log(`::group::${suite.label} tests`)
  else console.log(`\n=== ${suite.label} tests ${'='.repeat(Math.max(3, 60 - suite.label.length))}`)

  const total = { pass: 0, fail: 0, skip: 0 }
  let problem = suite.prepare?.() ?? null
  if (!problem && files.length === 0) problem = `No test files found for the ${name} suite.`
  if (!problem) {
    for (const file of files) {
      console.log(`\n--- ${file.slice(root.length + 1).replace(/\\/g, '/')}`)
      const outcome = await runScript(file, name === 'e2e' ? passthrough : [])
      for (const key of Object.keys(total)) total[key] += outcome.counts[key]
      const shown = file.slice(root.length + 1).replace(/\\/g, '/')
      if (outcome.code !== 0) problem = `${shown} exited with code ${outcome.code}`
      else if (outcome.counts.fail > 0) problem = `${shown} printed FAIL lines but exited 0`
      else if (outcome.counts.pass === 0) problem = `${shown} printed no PASS lines, so it checked nothing`
      if (problem && bail) break
    }
  }
  if (problem) console.error(`${inCI ? '::error title=' + suite.label + ' tests failed::' : ''}${suite.label} tests failed: ${problem}`)
  if (inCI) console.log('::endgroup::')
  results.push({ name, label: suite.label, ok: !problem, problem, ...total, seconds: (Date.now() - started) / 1000 })
  if (problem && bail) break
}

// --- Summary --------------------------------------------------------------------
console.log('\nSummary')
for (const r of results) {
  const detail = r.ok ? `${r.pass} passed${r.skip ? `, ${r.skip} skipped` : ''}` : `${r.fail} failed, ${r.pass} passed — ${r.problem}`
  console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.label.padEnd(12)} ${detail}  (${r.seconds.toFixed(1)}s)`)
}
const notRun = names.filter((name) => !results.some((r) => r.name === name))
if (notRun.length > 0) console.log(`  not run (stopped early): ${notRun.join(', ')}`)
process.exit(results.every((r) => r.ok) && notRun.length === 0 ? 0 : 1)
