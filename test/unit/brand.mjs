// Shared brand accent defaults (src/shared/brand.ts, no imports, so Node runs it directly).
import { FOLIO_ACCENT, FOLIO_ACCENT_NAME } from '../../src/shared/brand.ts'

let failed = 0
const expect = (name, actual, wanted) => {
  const same = JSON.stringify(actual) === JSON.stringify(wanted)
  if (!same) failed++
  console.log(`  ${same ? 'PASS' : 'FAIL'}  ${name}${same ? '' : `\n          got:    ${JSON.stringify(actual)}\n          wanted: ${JSON.stringify(wanted)}`}`)
}

console.log('Brand accent')
expect('default accent is Folio Azure (#0078D4)', FOLIO_ACCENT, '#0078D4')
expect('default accent is a 6-digit hex color', /^#[0-9a-f]{6}$/i.test(FOLIO_ACCENT), true)
expect('default accent name is Folio Azure', FOLIO_ACCENT_NAME, 'Folio Azure')

if (failed > 0) {
  console.log(`\n${failed} failed`)
  process.exit(1)
}
