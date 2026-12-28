// Tests for signature trust: builds real certificate chains with OpenSSL, signs PDFs with them and checks
// what verifySignatures says. Run with `pnpm test:integration` (needs `openssl` on PATH).
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const outDir = join(here, '.build-trust')

await build({
  configFile: false,
  logLevel: 'warn',
  root,
  resolve: { alias: { '@shared': join(root, 'src/shared') } },
  build: { ssr: join(here, 'trust.entry.ts'), outDir, emptyOutDir: true, minify: false, rollupOptions: { output: { format: 'es', entryFileNames: 'entry.mjs' } } }
})
const lib = await import(pathUrl(join(outDir, 'entry.mjs')))
function pathUrl(p) {
  return new URL(`file:///${p.replace(/\\/g, '/')}`).href
}

let failed = 0
let passed = 0
function check(name, ok, detail = '') {
  if (ok) passed++
  else failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`)
}

// --- A local "internet": serves CRLs and issuer certificates ------------------
const served = new Map()
const hits = []
const server = createServer((request, response) => {
  hits.push(request.url)
  const body = served.get(request.url)
  if (!body) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, { 'content-type': 'application/octet-stream' }).end(body)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

// --- Certificate authorities (OpenSSL) ----------------------------------------
const work = mkdtempSync(join(tmpdir(), 'folio-trust-'))
const opensslBin = (() => {
  const candidates = [
    process.env.OPENSSL_BIN,
    'openssl',
    ...(process.platform === 'win32'
      ? [
          'C:\\Program Files\\Git\\ucrt64\\bin\\openssl.exe',
          'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
          'C:\\Program Files\\OpenSSL-Win64\\bin\\openssl.exe',
          'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'
        ]
      : [])
  ].filter(Boolean)
  for (const bin of candidates) {
    if ((bin.includes('\\') || bin.includes('/')) && !existsSync(bin)) continue
    try {
      execFileSync(bin, ['version'], { stdio: ['ignore', 'pipe', 'pipe'] })
      return bin
    } catch {
      // Try next candidate.
    }
  }
  return 'openssl'
})()
const openssl = (args, cwd = work) => execFileSync(opensslBin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })

function config(dir, crlName, interName) {
  return `[ca]
default_ca = CA_default
[CA_default]
dir = ${dir.replace(/\\/g, '/')}
database = $dir/index.txt
new_certs_dir = $dir/newcerts
serial = $dir/serial
crlnumber = $dir/crlnumber
certificate = $dir/ca.crt
private_key = $dir/ca.key
default_md = sha256
default_days = 365
default_crl_days = 7
policy = policy_any
unique_subject = no
copy_extensions = none
[policy_any]
commonName = supplied
[req]
distinguished_name = dn
prompt = no
[dn]
CN = x
[v3_ca]
basicConstraints = critical,CA:TRUE
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
[v3_inter]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
crlDistributionPoints = URI:${base}/${crlName}
[v3_leaf]
basicConstraints = CA:FALSE
keyUsage = critical,digitalSignature,nonRepudiation
extendedKeyUsage = emailProtection
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
crlDistributionPoints = URI:${base}/${crlName}
authorityInfoAccess = caIssuers;URI:${base}/${interName}
[v3_leaf_nodp]
basicConstraints = CA:FALSE
keyUsage = critical,digitalSignature
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
`
}

/** A certificate authority: key, certificate, database and config, signed by `parent` (or self-signed). */
function makeCa(name, subject, parent, { algorithm = 'rsa', crlName, interName = 'inter.cer', extensions } = {}) {
  const dir = join(work, name)
  mkdirSync(join(dir, 'newcerts'), { recursive: true })
  writeFileSync(join(dir, 'index.txt'), '')
  writeFileSync(join(dir, 'serial'), '1000\n')
  writeFileSync(join(dir, 'crlnumber'), '1000\n')
  const cnf = join(dir, 'openssl.cnf')
  writeFileSync(cnf, config(dir, crlName ?? `${name}.crl`, interName))
  const keyArgs = algorithm === 'ec' ? ['-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256'] : ['-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048']
  openssl(['genpkey', ...keyArgs, '-out', join(dir, 'ca.key')])
  if (!parent) {
    openssl(['req', '-x509', '-new', '-key', join(dir, 'ca.key'), '-subj', `/CN=${subject}`, '-days', '3650', '-config', cnf, '-extensions', 'v3_ca', '-out', join(dir, 'ca.crt')])
  } else {
    openssl(['req', '-new', '-key', join(dir, 'ca.key'), '-subj', `/CN=${subject}`, '-out', join(dir, 'ca.csr'), '-config', cnf])
    openssl(['ca', '-batch', '-config', join(parent, 'openssl.cnf'), '-extensions', extensions ?? 'v3_inter', '-notext', '-in', join(dir, 'ca.csr'), '-out', join(dir, 'ca.crt')])
  }
  return dir
}

let leafCount = 0
/** A leaf certificate issued by `ca`, as a PKCS#12 file with `chain` included; returns its paths. */
function makeLeaf(ca, subject, { algorithm = 'rsa', extensions = 'v3_leaf', startdate, enddate, chain = [] } = {}) {
  const id = `leaf${++leafCount}`
  const key = join(work, `${id}.key`)
  const keyArgs = algorithm === 'ec' ? ['-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256'] : ['-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048']
  openssl(['genpkey', ...keyArgs, '-out', key])
  openssl(['req', '-new', '-key', key, '-subj', `/CN=${subject}`, '-out', join(work, `${id}.csr`), '-config', join(ca, 'openssl.cnf')])
  const dates = startdate ? ['-startdate', startdate, '-enddate', enddate] : []
  const cert = join(work, `${id}.crt`)
  openssl(['ca', '-batch', '-config', join(ca, 'openssl.cnf'), '-extensions', extensions, ...dates, '-notext', '-in', join(work, `${id}.csr`), '-out', cert])
  const p12 = join(work, `${id}.p12`)
  const certfile = chain.length > 0 ? ['-certfile', join(work, `${id}.chain.pem`)] : []
  if (chain.length > 0) writeFileSync(join(work, `${id}.chain.pem`), chain.map((path) => readFileSync(path)).join('\n'))
  openssl(['pkcs12', '-export', '-inkey', key, '-in', cert, ...certfile, '-name', subject, '-passout', 'pass:test', '-keypbe', 'PBE-SHA1-3DES', '-certpbe', 'PBE-SHA1-3DES', '-macalg', 'sha1', '-out', p12])
  return { key, cert, p12 }
}

function publishCrl(ca, name) {
  const pem = join(ca, `${name}.pem`)
  openssl(['ca', '-config', join(ca, 'openssl.cnf'), '-gencrl', '-out', pem])
  const der = join(ca, `${name}.der`)
  openssl(['crl', '-in', pem, '-outform', 'DER', '-out', der])
  served.set(`/${name}`, readFileSync(der))
}

function publishCert(path, name) {
  const der = join(work, `${name}.der`)
  openssl(['x509', '-in', path, '-outform', 'DER', '-out', der])
  served.set(`/${name}`, readFileSync(der))
}

// --- Build the world ------------------------------------------------------------
const rootCa = makeCa('root', 'Test Root CA', null, { crlName: 'root.crl' })
const interCa = makeCa('inter', 'Test Issuing CA', rootCa, { crlName: 'inter.crl' })
const rootCert = join(rootCa, 'ca.crt')
const interCert = join(interCa, 'ca.crt')
publishCert(interCert, 'inter.cer')

const good = makeLeaf(interCa, 'Alice Good', { chain: [interCert] })
const revoked = makeLeaf(interCa, 'Bob Revoked', { chain: [interCert] })
const expired = makeLeaf(interCa, 'Carol Expired', { chain: [interCert], startdate: '20200101000000Z', enddate: '20210101000000Z' })
const lonely = makeLeaf(interCa, 'Dave No Chain') // the file carries only the signer; the issuer is fetched from the AIA address
const withRoot = makeLeaf(interCa, 'Erin With Root', { chain: [interCert, rootCert] })
openssl(['ca', '-config', join(interCa, 'openssl.cnf'), '-revoke', revoked.cert])
publishCrl(rootCa, 'root.crl')
publishCrl(interCa, 'inter.crl')

const options = { certPath: '', password: 'test', reason: '', location: '', contact: '', page: 0, rect: null }
const blank = await (async () => {
  const doc = await PDFDocument.create()
  doc.addPage([300, 200])
  return doc.save()
})()
const signWith = (identity) => lib.signPdf(blank, new Uint8Array(readFileSync(identity.p12)), options)

function context(name, { online = true } = {}) {
  const store = new lib.TrustStore(join(work, `store-${name}`))
  store.online = online
  return { store, cacheDir: join(work, `crl-${name}`) }
}
const derOf = (path) => {
  const der = join(work, `${Math.random().toString(36).slice(2)}.der`)
  openssl(['x509', '-in', path, '-outform', 'DER', '-out', der])
  return readFileSync(der)
}
const first = async (pdf, ctx) => (await lib.verifySignatures(pdf, ctx))[0]

try {
  // 1. Nothing trusted yet: the signature is intact but nobody vouches for it.
  const signed = await signWith(good)
  if (process.env.TRUST_FIXTURE_DIR) {
    // For trying the app by hand: a signed PDF and the root certificate to trust.
    mkdirSync(process.env.TRUST_FIXTURE_DIR, { recursive: true })
    writeFileSync(join(process.env.TRUST_FIXTURE_DIR, 'signed.pdf'), signed)
    writeFileSync(join(process.env.TRUST_FIXTURE_DIR, 'root.pem'), readFileSync(rootCert))
    // The same signature in a visible box built in Acrobat's five layers (the "?" and "Signature Not Verified" the file carries).
    const lay = await PDFDocument.create()
    const layPage = lay.addPage([300, 200])
    const lc = lay.context
    const layFont = lc.register(lc.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' }))
    const layForm = (content, dict) => lc.register(lc.stream(content, { Type: 'XObject', Subtype: 'Form', ...dict }))
    const q0 = layForm('% DSBlank', { BBox: [0, 0, 100, 100] })
    const q1 = layForm(
      '% DSUnknown\nq\n1 G\n1 g\n0.1 0 0 0.1 9 0 cm\n0 g\n313 292 m\n313 404 325 453 432 529 c\n478 561 504 597 504 645 c\n504 736 440 760 391 760 c\n286 760 271 681 265 626 c\n100 625 l\n100 828 253 898 381 898 c\n451 898 679 878 679 650 c\n679 555 628 499 538 435 c\n488 399 467 376 467 292 c\n313 292 l\nh\n308 214 170 -164 re\nf\n0.44 G\n1.2 w\n1 1 0.4 rg\n287 318 m\n287 430 299 479 406 555 c\n451 587 478 623 478 671 c\n478 762 414 786 365 786 c\n260 786 245 707 239 652 c\n74 651 l\n74 854 227 924 355 924 c\n425 924 653 904 653 676 c\n653 581 602 525 512 461 c\n462 425 441 402 441 318 c\n287 318 l\nh\n282 240 170 -164 re\nB\nQ',
      { BBox: [0, 0, 100, 100] }
    )
    const q2 = layForm('BT\n1 0 0 1 2 15.6 Tm\n/F1 3.4 Tf\n(Digitally signed by Alice Good)Tj\n1 0 0 1 2 12.2 Tm\n(Test Issuing CA)Tj\n1 0 0 1 2 8.8 Tm\n(Date: 2026.10.30 22:07:10)Tj\nET', { BBox: [0, 0, 50, 30], Resources: { Font: { F1: layFont } } })
    const q3 = layForm('% DSBlank', { BBox: [0, 0, 100, 100] })
    const q4 = layForm('BT\n1 0 0 1 2 23.3 Tm\n/F1 4.7 Tf\n(Signature Not Verified)Tj\nET', { BBox: [0, 21, 50, 30], Resources: { Font: { F1: layFont } } })
    const layFrm = layForm('q 1 0 0 1 0 0 cm /n0 Do Q\nq 0.27 0 0 0.27 11.5 1.5 cm /n1 Do Q\nq 1 0 0 1 0 0 cm /n2 Do Q\nq 0.27 0 0 0.27 11.5 1.5 cm /n3 Do Q\nq 1 0 0 1 0 0 cm /n4 Do Q', { BBox: [0, 0, 50, 30], Resources: { XObject: { n0: q0, n1: q1, n2: q2, n3: q3, n4: q4 } } })
    const layAp = layForm('q 1 0 0 1 0 0 cm /FRM Do Q', { BBox: [0, 0, 50, 30], Resources: { XObject: { FRM: layFrm } } })
    const layValue = lc.register(
      lc.obj({
        Type: 'Sig',
        Filter: 'Adobe.PPKLite',
        SubFilter: 'adbe.pkcs7.detached',
        ByteRange: [0, 9999999999, 9999999999, 9999999999],
        Contents: PDFHexString.of('0'.repeat(16384)),
        M: PDFString.of("D:20261030220710+05'30'"),
        Name: PDFString.of('Alice Good')
      })
    )
    const layWidget = lc.register(lc.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Signature1'), F: 132, Rect: [40, 60, 190, 150], P: layPage.ref, V: layValue, AP: { N: layAp } }))
    layPage.node.set(PDFName.of('Annots'), lc.obj([layWidget]))
    lay.catalog.set(PDFName.of('AcroForm'), lc.obj({ Fields: [layWidget], SigFlags: 3 }))
    const layPrepared = lib.fixRanges(await lay.save({ useObjectStreams: false }))
    writeFileSync(join(work, 'layered.signed'), layPrepared.signed)
    openssl(['cms', '-sign', '-binary', '-md', 'sha256', '-in', join(work, 'layered.signed'), '-signer', good.cert, '-inkey', good.key, '-certfile', join(work, 'leaf1.chain.pem'), '-outform', 'DER', '-out', join(work, 'layered.sig')])
    writeFileSync(join(process.env.TRUST_FIXTURE_DIR, 'layered.pdf'), lib.embedSignature(layPrepared, readFileSync(join(work, 'layered.sig'))))
  }
  let ctx = context('a')
  let r = await first(signed, ctx)
  check('signature is intact', r.status === 'valid', JSON.stringify(r))
  check('untrusted without an anchor', r.trust.state === 'untrusted' && r.trust.path.length === 2, JSON.stringify(r.trust))
  check('path stops at the issuing CA', r.trust.path[1].role === 'top' && /Issuing CA/.test(r.trust.path[1].subject))
  check('message says nobody vouches for the signer', /none of your trusted certificates vouches/.test(r.message), r.message)
  check('signer name read', r.signer === 'Alice Good' && r.issuer === 'Test Issuing CA', `${r.signer} / ${r.issuer}`)

  // 2. The root is trusted: path built through the embedded intermediate, CRLs fetched.
  await ctx.store.add([derOf(rootCert)], 'user', '')
  hits.length = 0
  r = await first(signed, ctx)
  check('trusted once the root is trusted', r.trust.state === 'trusted', JSON.stringify(r.trust))
  check('path is signer, issuing CA, root', r.trust.path.map((p) => p.role).join() === 'signer,intermediate,anchor', r.trust.path.map((p) => p.role).join())
  check('revocation checked and good', r.trust.revocation === 'good', JSON.stringify(r.trust.notes))
  check('both CRLs were downloaded', hits.includes('/inter.crl') && hits.includes('/root.crl'), hits.join())
  check('source of trust is named', r.trust.source === 'a certificate you added', r.trust.source)
  check('signing time is from the signer clock', r.trust.timeFrom === 'signer-clock')
  check('trusted message', /signer’s certificate is trusted/.test(r.message), r.message)

  // 3. Second check uses the CRL cache, not the network.
  hits.length = 0
  r = await first(signed, ctx)
  check('CRLs come from the cache the second time', r.trust.state === 'trusted' && hits.length === 0, hits.join())

  // 4. Anchor at the intermediate (like Acrobat's EU list entries).
  const interOnly = context('b')
  await interOnly.store.add([derOf(interCert)], 'file', 'a file you imported (inter.cer)')
  r = await first(signed, interOnly)
  check('an intermediate can be the anchor', r.trust.state === 'trusted' && r.trust.path.length === 2 && r.trust.source.includes('inter.cer'), JSON.stringify(r.trust))

  // 5. Revoked signer.
  const revokedPdf = await signWith(revoked)
  r = await first(revokedPdf, ctx)
  check('revoked signer fails', r.trust.state === 'failed' && r.trust.revocation === 'revoked', JSON.stringify(r.trust))
  check('revoked message', /revoked/.test(r.message) && r.status === 'valid', r.message)

  // 6. Certificate that had expired when it signed.
  const expiredPdf = await signWith(expired)
  r = await first(expiredPdf, ctx)
  check('expired signer fails', r.trust.state === 'failed' && r.trust.problems.some((p) => /expired/.test(p)), JSON.stringify(r.trust))

  // 7. Offline with no cached CRL: still trusted, but revocation is said to be unchecked.
  const offline = context('c', { online: false })
  await offline.store.add([derOf(rootCert)], 'user', '')
  r = await first(signed, offline)
  check('offline: trusted, revocation unchecked', r.trust.state === 'trusted' && r.trust.revocation === 'unchecked' && r.trust.notes.some((n) => /couldn’t check whether .* was revoked/.test(n)), JSON.stringify(r.trust))

  // 8. The file lacks the issuer: it is fetched from the AIA address.
  const lonelyPdf = await signWith(lonely)
  hits.length = 0
  r = await first(lonelyPdf, ctx)
  check('missing issuer fetched from the AIA address', r.trust.state === 'trusted' && hits.includes('/inter.cer'), JSON.stringify(r.trust) + hits.join())
  r = await first(lonelyPdf, offline)
  check('offline: missing issuer leaves it untrusted', r.trust.state === 'untrusted', r.trust.state)

  // 9. Document changed after signing.
  const tampered = Uint8Array.from(signed)
  const at = Buffer.from(tampered).toString('latin1').indexOf('/MediaBox')
  tampered[at + 1] = 0x6d // "/MediaBox" -> "/mediaBox": same length, inside the signed range
  r = await first(tampered, ctx)
  check('a changed document is reported as changed', r.status === 'modified' && /changed after/.test(r.message), `${r.status} ${r.message}`)

  // 10. Root embedded in the file but not trusted: still untrusted, path shows the root.
  const rootEmbedded = await signWith(withRoot)
  r = await first(rootEmbedded, context('d'))
  check('an embedded root is not trusted by itself', r.trust.state === 'untrusted' && r.trust.path.length === 3 && r.trust.path[2].role === 'top', JSON.stringify(r.trust.path.map((p) => p.role)))

  // 11. ECDSA chain: root, issuing CA and signer all use P-256.
  const ecRoot = makeCa('ecroot', 'EC Root CA', null, { algorithm: 'ec', crlName: 'ecroot.crl' })
  const ecInter = makeCa('ecinter', 'EC Issuing CA', ecRoot, { algorithm: 'ec', crlName: 'ecinter.crl', interName: 'ecinter.cer' })
  publishCrl(ecRoot, 'ecroot.crl')
  publishCrl(ecInter, 'ecinter.crl')
  const ecLeaf = makeLeaf(ecInter, 'Eve EC', { algorithm: 'ec', chain: [join(ecInter, 'ca.crt')] })
  const prepared = await lib.prepareSignature(blank, options, 'Eve EC')
  writeFileSync(join(work, 'ec.signed'), prepared.signed)
  openssl(['cms', '-sign', '-binary', '-md', 'sha256', '-in', join(work, 'ec.signed'), '-signer', ecLeaf.cert, '-inkey', ecLeaf.key, '-certfile', join(work, `leaf${leafCount}.chain.pem`), '-outform', 'DER', '-out', join(work, 'ec.sig')])
  const ecPdf = lib.embedSignature(prepared, readFileSync(join(work, 'ec.sig')))
  const ecCtx = context('e')
  r = await first(ecPdf, ecCtx)
  check('an ECDSA signature checks out', r.status === 'valid', `${r.status} ${r.message}`)
  check('ECDSA signer is untrusted at first', r.trust.state === 'untrusted', JSON.stringify(r.trust.state))
  await ecCtx.store.add([derOf(join(ecRoot, 'ca.crt'))], 'user', '')
  r = await first(ecPdf, ecCtx)
  check('an ECDSA chain becomes trusted', r.trust.state === 'trusted' && r.trust.revocation === 'good', JSON.stringify(r.trust))

  // 12. The anchor file survives a restart, user choices win over imports and removal works.
  const persisted = new lib.TrustStore(ctx.store.dir)
  await persisted.load()
  check('anchors are saved to disk', persisted.size === 1 && persisted.list()[0].subject.includes('Test Root CA'), JSON.stringify(persisted.list()))
  await persisted.add([derOf(rootCert)], 'acrobat', 'Adobe Acrobat')
  check('a bulk import does not replace what the user trusted', persisted.list()[0].kind === 'user')
  await persisted.remove(persisted.list()[0].sha256)
  check('an anchor can be removed', persisted.size === 0)

  // 13. Acrobat's list: parse the format (hex and literal strings, escapes) and take only entries trusted for signatures.
  const rootDer = derOf(rootCert)
  const interDer = derOf(interCert)
  const literalOf = (der) => der.toString('latin1').replace(/[\\()]/g, '\\$&').replace(/\r/g, '\\r')
  const list =
    '%PPKLITE-2.1%âãÏÓ\n1 0 obj\n<</PPK<</AddressBook<</Entries[2 0 R 3 0 R 4 0 R]>>>>>>\nendobj\n' +
    `2 0 obj\n<</ABEType 1/Cert(${literalOf(rootDer)})/Editable false/ID 1/Source()/Trust 16482/Usage 1/Viewable false>>\nendobj\n` +
    `3 0 obj\n<</ABEType 1/Cert<${interDer.toString('hex')}>/Editable true/ID 2/Trust 96/Usage 1>>\nendobj\n` +
    `4 0 obj\n<</ABEType 2/Certs[2 0 R]/Name(group)>>\nendobj\n`
  const listBytes = Buffer.from(list, 'latin1')
  const entries = lib.readAcrobatTrustList(listBytes)
  check('Acrobat list: two certificates read, groups skipped', entries.length === 2 && entries[0].der.equals(rootDer) && entries[1].der.equals(interDer), `${entries.length}`)
  check('Acrobat list: only signature-trusted entries become anchors', lib.acrobatAnchors(listBytes).length === 1 && lib.acrobatAnchors(listBytes)[0].equals(rootDer))
  check('certificatesInFile takes Acrobat lists, PEM, DER and PKCS#7', (() => {
    const pem = readFileSync(rootCert)
    const p7 = join(work, 'bundle.p7b')
    openssl(['crl2pkcs7', '-nocrl', '-certfile', interCert, '-certfile', rootCert, '-outform', 'DER', '-out', p7])
    return lib.certificatesInFile(listBytes).length === 1 && lib.certificatesInFile(pem).length === 1 && lib.certificatesInFile(rootDer).length === 1 && lib.certificatesInFile(readFileSync(p7)).length === 2
  })())

  // 14. The real file on this PC, when Acrobat is installed: parses, holds CCA India 2022 as an anchor.
  const real = join(process.env.APPDATA ?? '', 'Adobe', 'Acrobat', 'DC', 'Security', 'addressbook.acrodata')
  if (existsSync(real)) {
    const bytes = readFileSync(real)
    const all = lib.readAcrobatTrustList(bytes)
    const anchors = lib.acrobatAnchors(bytes)
    const realStore = context('f')
    const counts = await realStore.store.add(anchors, 'acrobat', 'Adobe Acrobat')
    const names = realStore.store.list().map((c) => c.subject)
    check(`real Acrobat list: ${all.length} certificates, ${counts.added} usable as anchors`, all.length > 1000 && counts.added > 500, `${all.length}/${counts.added}`)
    check('real Acrobat list: CCA India 2022 is an anchor', names.some((n) => /CCA India 2022/.test(n)))
    check('real Acrobat list: Adobe Root CA G2 is an anchor', names.some((n) => /Adobe Root CA G2/.test(n)))
  } else {
    console.log('SKIP  real Acrobat list (not installed)')
  }

  // 15. Certification level is read from the signature's /Reference.
  const text = Buffer.from(signed).toString('latin1')
  const certified = Buffer.from(text.replace('/Type /Sig', '/Reference [<</TransformMethod /DocMDP /TransformParams <</P 2 /V /1.2>> >>]/Type /Sig'), 'latin1')
  r = await first(certified, ctx)
  check('DocMDP level is read', r.certification === 2, String(r.certification))
  r = await first(signed, ctx)
  check('no DocMDP means null', r.certification === null)

  // 16. The field that holds the signature is named, so a click on it can open the details instead of signing over it.
  r = await first(signed, ctx)
  check('signature field is identified', typeof r.fieldObjectId === 'number' && /^Signature\d+$/.test(r.fieldName), `${r.fieldObjectId} ${r.fieldName}`)

  // 17. PDF dates, as in a signature's /M entry.
  check('PDF date with offset', lib.parsePdfDate("D:20261030032006+05'30'")?.toISOString() === '2026-10-29T21:50:06.000Z', String(lib.parsePdfDate("D:20261030032006+05'30'")))
  check('PDF date in UTC and with a short form', lib.parsePdfDate('D:20261030032006Z')?.toISOString() === '2026-10-30T03:20:06.000Z' && lib.parsePdfDate('D:2026')?.toISOString() === '2026-01-01T00:00:00.000Z')
  check('not a PDF date', lib.parsePdfDate('yesterday') === null)

  // 18. The layered appearance Acrobat and UIDAI use: where the validity mark, the status label and the text sit.
  let lastHints = []
  const layered = async (textLayer) => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([300, 200])
    const c = pdf.context
    const font = c.register(c.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' }))
    const form = (content, dict) => c.register(c.stream(content, { Type: 'XObject', Subtype: 'Form', ...dict }))
    const n0 = form('% DSBlank', { BBox: [0, 0, 100, 100] })
    const n1 = form('% DSUnknown\nq\n1 G\n0.1 0 0 0.1 9 0 cm\n313 292 m\n313 404 325 453 432 529 c\nf\nQ', { BBox: [0, 0, 100, 100] })
    const n2 = form(textLayer, { BBox: [0, 0, 50, 30], Resources: { Font: { F1: font } } })
    const n3 = form('% DSBlank', { BBox: [0, 0, 100, 100] })
    const n4 = form('BT\n1 0 0 1 2 23.3 Tm\n/F1 4.7 Tf\n(Signature Not Verified)Tj\nET', { BBox: [0, 21, 50, 30], Resources: { Font: { F1: font } } })
    const frm = form(
      'q 1 0 0 1 0 0 cm /n0 Do Q\nq 0.27 0 0 0.27 11.5 1.5 cm /n1 Do Q\nq 1 0 0 1 0 0 cm /n2 Do Q\nq 0.27 0 0 0.27 11.5 1.5 cm /n3 Do Q\nq 1 0 0 1 0 0 cm /n4 Do Q',
      { BBox: [0, 0, 50, 30], Resources: { XObject: { n0, n1, n2, n3, n4 } } }
    )
    const ap = form('q 1 0 0 1 0 0 cm /FRM Do Q', { BBox: [0, 0, 50, 30], Resources: { XObject: { FRM: frm } } })
    const value = c.register(c.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', M: PDFString.of("D:20261030032006+05'30'"), Reason: PDFString.of('Because') }))
    c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Signature1'), Rect: [80, 339, 130, 369], P: page.ref, V: value, AP: { N: ap } }))
    const fields = lib.readSignatureFields(await PDFDocument.load(await pdf.save()))
    lastHints = fields.hints
    return fields.looks
  }
  const layerText =
    'BT\n1 0 0 1 2 15.6 Tm\n/F1 3.4 Tf\n(Digitally signed by DS Unique)Tj\n1 0 0 1 2 12.2 Tm\n(Identification Authority of India)Tj\n1 0 0 1 2 8.8 Tm\n(06)Tj\n1 0 0 1 2 5.41 Tm\n(Date: 2026.10.30 03:20:06)Tj\n1 0 0 1 2 2.01 Tm\n(IST)Tj\nET'
  const looks = await layered(layerText)
  check('appearance: one signed field found', looks.length === 1 && looks[0].fieldName === 'Signature1', JSON.stringify(looks))
  const look = looks[0]
  check('appearance: box and label', look && look.box.join() === '0,0,50,30' && look.label.x === 2 && look.label.y === 23.3 && look.label.size === 4.7, JSON.stringify(look?.label))
  check('appearance: mark placed by the layer matrix', look && Math.abs(look.mark.x - 11.5) < 1e-9 && Math.abs(look.mark.y - 1.5) < 1e-9 && Math.abs(look.mark.width - 27) < 1e-9 && Math.abs(look.mark.height - 27) < 1e-9, JSON.stringify(look?.mark))
  check('appearance: the five text lines stay', look && look.lines.length === 5 && look.lines[0].text === 'Digitally signed by DS Unique' && look.lines[0].y === 15.6 && look.lines[0].size === 3.4 && look.lines[4].text === 'IST', JSON.stringify(look?.lines))
  check('signature texts are read for the app to pass on', lastHints.length === 1 && lastHints[0].signedAt === '2026-10-29T21:50:06.000Z' && lastHints[0].reason === 'Because' && lastHints[0].fieldName === 'Signature1' && lastHints[0].fieldObjectId === look.fieldObjectId, JSON.stringify(lastHints))
  const hinted = (await lib.verifySignatures(signed, ctx, [{ fieldObjectId: look.fieldObjectId === null ? -1 : (await first(signed, ctx)).fieldObjectId, fieldName: 'Sig9', signedAt: '', reason: 'Hinted reason', location: 'Hinted place' }]))[0]
  check('hints replace what the file text says', hinted.reason === 'Hinted reason' && hinted.location === 'Hinted place' && hinted.fieldName === 'Sig9', JSON.stringify([hinted.reason, hinted.location, hinted.fieldName]))
  const withPicture = await layered(layerText + '\n0 0 10 10 re f')
  check('appearance: a layer with other drawing is left as the file draws it', withPicture.length === 0, JSON.stringify(withPicture))

  // 19. Detached CMS signatures without signedAttrs (RFC 5652 allows omitting them; e.g. Income Tax / e-Mudhra PDFs).
  const noAttrPrepared = await lib.prepareSignature(blank, options, 'Alice Good')
  const noAttrSigned = join(work, 'noattr.signed')
  const noAttrSig = join(work, 'noattr.sig')
  const noAttrChain = join(work, 'noattr.chain.pem')
  writeFileSync(noAttrSigned, noAttrPrepared.signed)
  writeFileSync(noAttrChain, readFileSync(interCert))
  openssl(['cms', '-sign', '-binary', '-noattr', '-md', 'sha256', '-in', noAttrSigned, '-signer', good.cert, '-inkey', good.key, '-certfile', noAttrChain, '-outform', 'DER', '-out', noAttrSig])
  const noAttrPdf = lib.embedSignature(noAttrPrepared, readFileSync(noAttrSig))
  const noAttrCtx = context('g')
  await noAttrCtx.store.add([derOf(rootCert)], 'user', '')
  r = await first(noAttrPdf, noAttrCtx)
  check('signature without signedAttrs verifies and is trusted', r.status === 'valid' && r.trust.state === 'trusted' && r.trust.revocation === 'good', JSON.stringify(r))
  check('signature without signedAttrs falls back to /M for signing time', r.signedAt !== null && r.trust.timeFrom === 'signer-clock', JSON.stringify({ signedAt: r.signedAt, timeFrom: r.trust.timeFrom }))
  const noAttrTampered = Uint8Array.from(noAttrPdf)
  const noAttrAt = Buffer.from(noAttrTampered).toString('latin1').indexOf('/MediaBox')
  noAttrTampered[noAttrAt + 1] = 0x6d
  r = await first(noAttrTampered, noAttrCtx)
  check('tampered signature without signedAttrs fails verification', r.status === 'invalid', `${r.status} ${r.message}`)

  const ecNoAttrPrepared = await lib.prepareSignature(blank, options, 'Eve EC')
  writeFileSync(join(work, 'ec-noattr.signed'), ecNoAttrPrepared.signed)
  openssl(['cms', '-sign', '-binary', '-noattr', '-md', 'sha256', '-in', join(work, 'ec-noattr.signed'), '-signer', ecLeaf.cert, '-inkey', ecLeaf.key, '-certfile', join(ecInter, 'ca.crt'), '-outform', 'DER', '-out', join(work, 'ec-noattr.sig')])
  const ecNoAttrPdf = lib.embedSignature(ecNoAttrPrepared, readFileSync(join(work, 'ec-noattr.sig')))
  r = await first(ecNoAttrPdf, ecCtx)
  check('ECDSA signature without signedAttrs verifies and is trusted', r.status === 'valid' && r.trust.state === 'trusted', `${r.status} ${r.trust.state} ${r.message}`)
} finally {
  server.close()
  rmSync(work, { recursive: true, force: true })
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
