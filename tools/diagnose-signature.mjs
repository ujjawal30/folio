// Runs the app's signature steps on one PDF and says where they stop: the appearance layout, the texts the
// signature carries, and the trust verdict. It prints no page content.
//   $env:PDF_PASSWORD = "<password>"   (only for a protected file)
//   node tools/diagnose-signature.mjs <file.pdf>
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { PDFDocument } from 'pdf-lib'

const path = process.argv[2]
if (!path) {
  console.error('Usage: node tools/diagnose-signature.mjs <file.pdf>')
  process.exit(2)
}
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const outDir = join(here, '.build-diagnose')
await build({
  configFile: false,
  logLevel: 'warn',
  root,
  resolve: { alias: { '@shared': join(root, 'src/shared') } },
  build: { ssr: join(root, 'test/integration/trust.entry.ts'), outDir, emptyOutDir: true, minify: false, rollupOptions: { output: { format: 'es', entryFileNames: 'entry.mjs' } } }
})
const lib = await import(new URL(`file:///${join(outDir, 'entry.mjs').replace(/\\/g, '/')}`).href)

const original = readFileSync(path)
const work = mkdtempSync(join(tmpdir(), 'folio-diagnose-'))
try {
  // 1. The unprotected copy, as the app's worker makes it: pdf-lib first, PDFium (with the password) when that fails.
  let plain = original
  try {
    await PDFDocument.load(original, { updateMetadata: false })
    console.log('protected: no (pdf-lib reads the file as it is)')
  } catch (error) {
    console.log(`pdf-lib cannot read the file as it is (${error.constructor.name}); using PDFium to drop the protection, as the app does`)
    const { init } = await import('@embedpdf/pdfium')
    const { PdfiumNative } = await import('@embedpdf/engines/pdfium')
    const pdfium = await init({ wasmBinary: readFileSync(join(root, 'node_modules/@embedpdf/pdfium/dist/pdfium.wasm')) })
    const native = new PdfiumNative(pdfium, { fontFallback: null })
    const opened = await native
      .openDocumentBuffer({ id: 'd', content: original.buffer.slice(original.byteOffset, original.byteOffset + original.byteLength) }, { password: process.env.PDF_PASSWORD ?? '' })
      .toPromise()
      .catch((failure) => {
        console.error(failure?.reason?.code === 4 ? 'This file needs a password: set $env:PDF_PASSWORD for this run.' : `PDFium could not open it: ${failure}`)
        process.exit(3)
      })
    if (opened.isEncrypted) await native.removeEncryption(opened).toPromise()
    plain = Buffer.from(await native.saveAsCopy(opened).toPromise())
  }

  // 2. What the worker reads from it: the signature's texts and the appearance layout.
  const why = []
  const fields = lib.readSignatureFields(await PDFDocument.load(plain, { updateMetadata: false }), why)
  console.log(`appearance layouts read: ${fields.looks.length}`)
  for (const look of fields.looks) console.log(`  fieldObjectId=${look.fieldObjectId} box=${look.box} mark=${JSON.stringify(look.mark)} label=${JSON.stringify(look.label)} lines=${look.lines.length}`)
  for (const reason of why) console.log(`  not read: ${reason}`)
  for (const hint of fields.hints) console.log(`  signature text: fieldObjectId=${hint.fieldObjectId} fieldName=${JSON.stringify(hint.fieldName)} signedAt=${hint.signedAt || '(none)'} reason=${JSON.stringify(hint.reason)} location=${JSON.stringify(hint.location)}`)

  // 3. The verdict on the file as it is on disk, with Acrobat's list trusted.
  const store = new lib.TrustStore(join(work, 'store'))
  store.online = false
  const acrobat = join(process.env.APPDATA ?? '', 'Adobe', 'Acrobat', 'DC', 'Security', 'addressbook.acrodata')
  try {
    await store.add(lib.certificatesInFile(readFileSync(acrobat)), 'acrobat', 'Adobe Acrobat')
  } catch {
    console.log('(Acrobat list not found; trust will be "untrusted")')
  }
  const reports = await lib.verifySignatures(new Uint8Array(original), { store, cacheDir: join(work, 'crl') }, fields.hints)
  console.log(`signatures: ${reports.length}`)
  for (const r of reports) console.log(`  status=${r.status} trust=${r.trust.state} revocation=${r.trust.revocation} timeFrom=${r.trust.timeFrom} fieldObjectId=${r.fieldObjectId} signedAt=${r.signedAt}`)
  const ids = new Set(reports.map((r) => r.fieldObjectId))
  const valid = reports.some((r) => r.status === 'valid' && r.trust.state === 'trusted')
  console.log(`ids line up: ${fields.looks.length > 0 && fields.looks.every((look) => ids.has(look.fieldObjectId))}`)
  console.log(`the box would show: ${fields.looks.length > 0 && valid ? 'Signature valid (green check)' : 'the file\'s own drawing'}`)
} finally {
  rmSync(work, { recursive: true, force: true })
  rmSync(outDir, { recursive: true, force: true })
}
