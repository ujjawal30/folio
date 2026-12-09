import { X509Certificate, createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { SignatureTrust, TrustPathEntry } from '@shared/ipc'
import { certificateParts, certificatesFromCms, crlAddresses, hashForSignatureAlgorithm, parseCrl, verifyRaw } from './der'
import { commonName, sha256, sourceName, type Anchor, type TrustStore } from './store'

// Decides whether a signer's certificate is vouched for by a trusted certificate, the way Acrobat does:
// build a path from the signer up to an anchor in the trust store, check every certificate in it as of the
// signing time (one reference time for the whole path), then ask the issuers' CRLs whether any was revoked.

export interface TrustContext {
  store: TrustStore
  /** Where downloaded CRLs are kept. */
  cacheDir: string
  /** How to download a CRL or a missing issuer; tests replace it. */
  fetchBytes?: (url: string) => Promise<Buffer>
}

export interface TrustRequest {
  /** The certificate that made the signature. */
  signer: Buffer
  /** Every other certificate the signature carried. */
  pool: Buffer[]
  /** CRLs the signature carried. */
  embeddedCrls: Buffer[]
  /** When the signer says they signed, or null if the signature does not say. */
  at: Date | null
}

interface Cert {
  x: X509Certificate
  der: Buffer
  id: string
}

const MAX_DOWNLOAD = 32 * 1024 * 1024
// Extended key usages that allow signing a document: any, e-mail protection, Adobe's "authentic documents", Microsoft's and the standard document signing.
const SIGNING_USAGES = new Set(['2.5.29.37.0', '1.3.6.1.5.5.7.3.4', '1.2.840.113583.1.1.5', '1.3.6.1.4.1.311.10.3.12', '1.3.6.1.5.5.7.3.36'])

function wrap(der: Buffer): Cert | null {
  try {
    return { x: new X509Certificate(der), der, id: sha256(der) }
  } catch {
    return null
  }
}

export { commonName }

const issuedBy = (child: X509Certificate, parent: X509Certificate): boolean => {
  try {
    return child.checkIssued(parent) && child.verify(parent.publicKey)
  } catch {
    return false
  }
}

async function downloadBytes(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`The server returned an error (${response.status}).`)
  if (Number(response.headers.get('content-length') ?? 0) > MAX_DOWNLOAD) throw new Error('The download was too large to use.')
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length > MAX_DOWNLOAD) throw new Error('The download was too large to use.')
  return bytes
}

// --- Path building ----------------------------------------------------------

interface Found {
  path: Cert[]
  anchor: Anchor | null
}

function findPath(leaf: Cert, pool: Map<string, Cert[]>, store: TrustStore): Found {
  const walk = (current: Cert, path: Cert[]): Found => {
    const anchor = store.get(current.id)
    if (anchor) return { path, anchor }
    if (path.length > 10) return { path, anchor: null }
    const seen = new Set(path.map((cert) => cert.id))
    const candidates: Cert[] = [
      ...store.withSubject(current.x.issuer).map((a) => ({ x: a.x509, der: a.der, id: a.sha256 })),
      ...(pool.get(current.x.issuer) ?? [])
    ].filter((cert, index, all) => !seen.has(cert.id) && all.findIndex((other) => other.id === cert.id) === index)
    let best: Found = { path, anchor: null }
    for (const candidate of candidates) {
      if (!issuedBy(current.x, candidate.x)) continue
      const result = walk(candidate, [...path, candidate])
      if (result.anchor) return result
      if (result.path.length > best.path.length) best = result
    }
    return best
  }
  return walk(leaf, [leaf])
}

const aiaAddresses = (x: X509Certificate): string[] =>
  [...(x.infoAccess ?? '').matchAll(/CA Issuers - URI:(https?:\/\/\S+)/gi)].map((match) => match[1])

async function fetchIssuers(x: X509Certificate, ctx: TrustContext): Promise<Cert[]> {
  const fetchBytes = ctx.fetchBytes ?? downloadBytes
  const found: Cert[] = []
  for (const address of aiaAddresses(x)) {
    try {
      const bytes = await fetchBytes(address)
      const single = wrap(bytes)
      const ders = single ? [bytes] : certificatesFromCms(bytes)
      for (const der of ders) {
        const cert = wrap(der)
        if (cert) found.push(cert)
      }
    } catch {
      // The next address, or the path simply stops here.
    }
  }
  return found
}

// --- Revocation -------------------------------------------------------------

type CrlOutcome = { state: 'good' } | { state: 'revoked'; at: Date; reason: number | null } | { state: 'none'; why: string }

async function loadCrl(url: string, ctx: TrustContext): Promise<Buffer | null> {
  const file = join(ctx.cacheDir, `${createHash('sha1').update(url).digest('hex')}.crl`)
  try {
    const cached = await readFile(file)
    const crl = parseCrl(cached)
    if (!crl.nextUpdate || crl.nextUpdate.getTime() > Date.now()) return cached
  } catch {
    // Not cached, or unreadable: download it.
  }
  if (!ctx.store.online) return null
  const bytes = await (ctx.fetchBytes ?? downloadBytes)(url)
  parseCrl(bytes) // Reject anything that is not a CRL before it reaches the cache.
  await mkdir(ctx.cacheDir, { recursive: true })
  await writeFile(file, bytes)
  return bytes
}

/** Whether `crl` speaks for `issuer` and is current as of `when`; the verdict on `serial` if so, else why not. */
function readCrl(der: Buffer, issuer: Cert, serial: string, when: Date): CrlOutcome {
  const crl = parseCrl(der)
  if (crl.delta) return { state: 'none', why: 'a partial revocation list' }
  if (!crl.issuer.equals(certificateParts(issuer.der).subject)) return { state: 'none', why: 'a revocation list from another issuer' }
  if (!verifyRaw(hashForSignatureAlgorithm(crl.signatureAlgorithm), issuer.x.publicKey, crl.tbs, crl.signature)) {
    return { state: 'none', why: 'a revocation list whose signature doesn’t check out' }
  }
  if (crl.nextUpdate && when.getTime() > crl.nextUpdate.getTime()) return { state: 'none', why: 'an out-of-date revocation list' }
  if (crl.thisUpdate.getTime() > when.getTime() + 24 * 3600 * 1000) return { state: 'none', why: 'a revocation list dated after the check' }
  const entry = crl.revoked.get(serial)
  // Reason 8 (removeFromCRL) lifts a hold.
  return entry && entry.reason !== 8 ? { state: 'revoked', at: entry.at, reason: entry.reason } : { state: 'good' }
}

async function revocationOf(cert: Cert, issuer: Cert, at: Date, embedded: Buffer[], ctx: TrustContext): Promise<CrlOutcome> {
  const serial = certificateParts(cert.der).serial
  let why = 'the certificate doesn’t say where to check for revocation'
  for (const der of embedded) {
    try {
      const outcome = readCrl(der, issuer, serial, at)
      if (outcome.state !== 'none') return outcome
    } catch {
      // A CRL that cannot be read says nothing.
    }
  }
  for (const address of crlAddresses(certificateParts(cert.der))) {
    try {
      const der = await loadCrl(address, ctx)
      if (!der) {
        why = 'the revocation list isn’t saved and internet access is turned off'
        continue
      }
      const outcome = readCrl(der, issuer, serial, new Date())
      if (outcome.state !== 'none') return outcome
      why = `${address} gave ${outcome.why}`
    } catch (error) {
      // Node's fetch says only "fetch failed"; the reason is in `cause`.
      const cause = (error as { cause?: { code?: string; message?: string } } | null)?.cause
      const detail = cause?.code ?? cause?.message ?? (error instanceof Error ? error.message : String(error))
      why = `${address} couldn’t be downloaded (${detail})`
    }
  }
  return { state: 'none', why }
}

// --- The verdict ------------------------------------------------------------

const toEntry = (cert: Cert, role: TrustPathEntry['role']): TrustPathEntry => ({
  subject: commonName(cert.x.subject),
  issuer: commonName(cert.x.issuer),
  notBefore: new Date(cert.x.validFrom).toISOString(),
  notAfter: new Date(cert.x.validTo).toISOString(),
  sha256: cert.id,
  der: cert.der.toString('base64'),
  role
})

export const UNCHECKED: SignatureTrust = {
  state: 'unchecked',
  source: '',
  path: [],
  revocation: 'unchecked',
  referenceTime: '',
  timeFrom: 'now',
  notes: [],
  problems: []
}

export async function evaluateTrust(request: TrustRequest, ctx: TrustContext): Promise<SignatureTrust> {
  const leaf = wrap(request.signer)
  if (!leaf) return { ...UNCHECKED, problems: ['Folio couldn’t read the signer’s certificate.'] }
  const when = request.at ?? new Date()
  const notes: string[] = []
  const problems: string[] = []

  const pool = new Map<string, Cert[]>()
  const addToPool = (cert: Cert): void => {
    const list = pool.get(cert.x.subject) ?? []
    if (!list.some((other) => other.id === cert.id)) pool.set(cert.x.subject, [...list, cert])
  }
  for (const der of request.pool) {
    const cert = wrap(der)
    if (cert) addToPool(cert)
  }

  let found = findPath(leaf, pool, ctx.store)
  // A path that stops short may only be missing an issuer the certificate says where to fetch.
  for (let round = 0; round < 3 && !found.anchor && ctx.store.online; round++) {
    const top = found.path[found.path.length - 1]
    if (top.x.checkIssued(top.x)) break
    const fetched = await fetchIssuers(top.x, ctx)
    if (fetched.length === 0) break
    fetched.forEach(addToPool)
    const next = findPath(leaf, pool, ctx.store)
    if (next.path.length <= found.path.length && !next.anchor) break
    found = next
  }
  const { path, anchor } = found

  const name = (index: number): string => `“${commonName(path[index].x.subject)}”`
  path.forEach((cert, index) => {
    if (when.getTime() < new Date(cert.x.validFrom).getTime()) problems.push(`${name(index)} wasn’t valid yet when the document was signed.`)
    if (when.getTime() > new Date(cert.x.validTo).getTime()) problems.push(`${name(index)} had expired when the document was signed.`)
  })
  // Certificates between the signer and the anchor must be allowed to issue certificates. The anchor itself is trusted as it is.
  for (let index = 1; index < path.length - (anchor ? 1 : 0); index++) {
    if (!path[index].x.ca) problems.push(`${name(index)} isn’t allowed to vouch for other certificates.`)
  }
  const usages = leaf.x.keyUsage ?? []
  if (usages.length > 0 && !usages.some((usage) => SIGNING_USAGES.has(usage))) {
    notes.push('The signer’s certificate wasn’t issued for signing documents.')
  }

  let revocation: SignatureTrust['revocation'] = 'unchecked'
  if (anchor && problems.length === 0) {
    const outcomes = await Promise.all(
      path.slice(0, -1).map((cert, index) => revocationOf(cert, path[index + 1], when, request.embeddedCrls, ctx))
    )
    const revoked = outcomes.findIndex((outcome) => outcome.state === 'revoked')
    if (revoked >= 0) {
      const outcome = outcomes[revoked] as { state: 'revoked'; at: Date }
      revocation = 'revoked'
      problems.push(`${name(revoked)} was revoked on ${outcome.at.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}.`)
    } else if (outcomes.length > 0 && outcomes.every((outcome) => outcome.state === 'good')) {
      revocation = 'good'
    } else {
      outcomes.forEach((outcome, index) => {
        if (outcome.state === 'none') notes.push(`Folio couldn’t check whether ${name(index)} was revoked: ${outcome.why}.`)
      })
    }
  }

  const timeFrom: SignatureTrust['timeFrom'] = request.at ? 'signer-clock' : 'now'
  const entries = path.map((cert, index) =>
    toEntry(cert, index === 0 ? 'signer' : index === path.length - 1 ? (anchor ? 'anchor' : 'top') : 'intermediate')
  )
  const result: SignatureTrust = {
    state: 'untrusted',
    source: '',
    path: entries,
    revocation,
    referenceTime: when.toISOString(),
    timeFrom,
    notes,
    problems
  }
  if (!anchor) {
    const top = path[path.length - 1]
    result.notes.unshift(
      path.length === 1 && top.x.checkIssued(top.x)
        ? 'The signer’s certificate is self-signed and is not in your trusted certificates.'
        : `The certificate path ends at “${commonName(top.x.subject)}”, which is not in your trusted certificates.`
    )
    return result
  }
  result.source = sourceName(anchor)
  result.state = problems.length > 0 ? 'failed' : 'trusted'
  if (result.state === 'trusted') {
    result.notes.unshift('Every certificate linking the signer to a trusted certificate was valid when the document was signed.')
    if (revocation === 'good') result.notes.push('None of those certificates has been revoked.')
  }
  result.notes.push(timeFrom === 'signer-clock' ? 'The signing time is from the clock on the signer’s computer.' : 'The signature has no signing time, so today’s date was used.')
  result.notes.push(`Source of trust: ${result.source}.`)
  return result
}
