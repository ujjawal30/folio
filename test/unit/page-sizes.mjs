// Standard page sizes and the custom size choice (src/shared/pageSizes.ts, no imports, so Node runs it directly).
import {
  PAGE_SIZE_PRESETS,
  customProblem,
  defaultPageSize,
  presetLabel,
  resolveFixedPageSize,
  resolvePageSize,
  sanitizePageDimensions
} from '../../src/shared/pageSizes.ts'

let failed = 0
const expect = (name, actual, wanted) => {
  const same = JSON.stringify(actual) === JSON.stringify(wanted)
  if (!same) failed++
  console.log(`  ${same ? 'PASS' : 'FAIL'}  ${name}${same ? '' : `\n          got:    ${JSON.stringify(actual)}\n          wanted: ${JSON.stringify(wanted)}`}`)
}
const choice = (patch) => ({ ...defaultPageSize(), ...patch })
const rounded = (size) => (size && size !== 'image' ? { width: Math.round(size.width * 100) / 100, height: Math.round(size.height * 100) / 100 } : size)

console.log('Page sizes')
expect('US Letter is 612 x 792 pt', rounded(resolvePageSize(choice({ id: 'letter' }))), { width: 612, height: 792 })
expect('US Legal is 612 x 1008 pt', rounded(resolvePageSize(choice({ id: 'legal' }))), { width: 612, height: 1008 })
expect('A4 is 595.28 x 841.89 pt', rounded(resolvePageSize(choice({ id: 'a4' }))), { width: 595.28, height: 841.89 })
expect('A3 is 841.89 x 1190.55 pt', rounded(resolvePageSize(choice({ id: 'a3' }))), { width: 841.89, height: 1190.55 })
expect('A5 is 419.53 x 595.28 pt', rounded(resolvePageSize(choice({ id: 'a5' }))), { width: 419.53, height: 595.28 })
expect('Tabloid is 792 x 1224 pt', rounded(resolvePageSize(choice({ id: 'tabloid' }))), { width: 792, height: 1224 })
expect('landscape swaps width and height', rounded(resolvePageSize(choice({ id: 'a4', landscape: true }))), { width: 841.89, height: 595.28 })
expect('"image" is passed through', resolvePageSize(choice({ id: 'image' })), 'image')
expect('an unknown id falls back to the first preset', rounded(resolvePageSize(choice({ id: 'nonsense' }))), { width: 612, height: 792 })
expect('every preset is portrait and unique', PAGE_SIZE_PRESETS.every((entry) => entry.width <= entry.height) && new Set(PAGE_SIZE_PRESETS.map((entry) => entry.id)).size === PAGE_SIZE_PRESETS.length, true)
expect('labels show the measurements', presetLabel(PAGE_SIZE_PRESETS.find((entry) => entry.id === 'a4')), 'A4 (210 × 297 mm)')
expect('US labels are in inches', presetLabel(PAGE_SIZE_PRESETS.find((entry) => entry.id === 'legal')), 'US Legal (8.5 × 14 in)')

console.log('Custom size')
expect('inches', rounded(resolvePageSize(choice({ id: 'custom', customWidth: '5', customHeight: '7', customUnit: 'in' }))), { width: 360, height: 504 })
expect('millimetres', rounded(resolvePageSize(choice({ id: 'custom', customWidth: '100', customHeight: '150', customUnit: 'mm' }))), { width: 283.46, height: 425.2 })
expect('centimetres with a decimal comma', rounded(resolvePageSize(choice({ id: 'custom', customWidth: '10,5', customHeight: '15', customUnit: 'cm' }))), { width: 297.64, height: 425.2 })
expect('points', rounded(resolvePageSize(choice({ id: 'custom', customWidth: '300', customHeight: '400', customUnit: 'pt' }))), { width: 300, height: 400 })
expect('a custom size ignores landscape', rounded(resolvePageSize(choice({ id: 'custom', landscape: true, customWidth: '5', customHeight: '7' }))), { width: 360, height: 504 })
expect('an empty width is refused', customProblem(choice({ id: 'custom', customWidth: '' })), 'Width must be a number.')
expect('text is refused', customProblem(choice({ id: 'custom', customHeight: 'tall' })), 'Height must be a number.')
expect('zero is refused', resolvePageSize(choice({ id: 'custom', customWidth: '0' })), null)
expect('over 200 in is refused', resolvePageSize(choice({ id: 'custom', customWidth: '201' })), null)
expect('200 in is allowed', rounded(resolvePageSize(choice({ id: 'custom', customWidth: '200', customHeight: '200' }))), { width: 14400, height: 14400 })
expect('the message names the range', customProblem(choice({ id: 'custom', customWidth: '300' })), 'Width must be between 0.04 and 200 in.')
expect('a preset has no custom problem', customProblem(choice({ id: 'a4', customWidth: 'bad' })), null)
expect('an invalid custom size falls back to Letter where a size is required', resolveFixedPageSize(choice({ id: 'custom', customWidth: 'x' })), { width: 612, height: 792 })

console.log('Sizes from outside')
expect('a good size is kept', sanitizePageDimensions({ width: 300, height: 500 }), { width: 300, height: 500 })
expect('junk becomes Letter', sanitizePageDimensions({ width: 'a', height: 5 }), { width: 612, height: 792 })
expect('a missing value becomes Letter', sanitizePageDimensions(undefined), { width: 612, height: 792 })
expect('huge values become Letter', sanitizePageDimensions({ width: 1e9, height: 500 }), { width: 612, height: 792 })

if (failed > 0) {
  console.log(`\n${failed} failed`)
  process.exit(1)
}
