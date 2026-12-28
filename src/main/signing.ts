import { X509Certificate, createHash, generateKeyPair, randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import forge from 'node-forge'
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts, type PDFRef } from 'pdf-lib'
import type { CertificateInfo, SignatureHint, SignatureReport, SignRequestOptions } from '@shared/ipc'
import { parsePdfDate } from '@shared/pdfDate'
import { OID, certificateParts, crlsFromArchival, crlsFromCms, parse as parseDer, verifyRaw } from './trust/der'
import { UNCHECKED, evaluateTrust, type TrustContext } from './trust/validate'

// Digital signatures: CMS (PKCS#7) detached signatures, subfilter adbe.pkcs7.detached, the form
// Acrobat and other readers validate. The signature covers every byte of the file except the
// space reserved for the signature itself, so it must be the last thing written to the file.

const PLACEHOLDER_HEX = 16384
const RANGE_PLACEHOLDER = 9999999999
export { parsePdfDate }
const SHA256 = forge.pki.oids['sha256']

const generate = promisify(generateKeyPair)

// --- Certificates -----------------------------------------------------------

export interface NewCertificate {
  name: string
  organization: string
  email: string
  years: number
  password: string
}

/** A self-signed digital ID (RSA 2048, SHA-256) as PKCS#12 bytes. */
export async function createCertificate(request: NewCertificate): Promise<Uint8Array> {
  if (!request.name.trim()) throw new Error('Enter a name for the digital ID.')
  if (request.password.length < 4) throw new Error('Choose a password of at least four characters.')
  const { privateKey, publicKey } = await generate('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  })
  const key = forge.pki.privateKeyFromPem(privateKey)
  const certificate = forge.pki.createCertificate()
  certificate.publicKey = forge.pki.publicKeyFromPem(publicKey)
  certificate.serialNumber = randomBytes(12).toString('hex').replace(/^([89a-f])/, '0$1')
  certificate.validity.notBefore = new Date(Date.now() - 60_000)
  certificate.validity.notAfter = new Date(Date.now() + Math.max(1, Math.min(30, request.years)) * 365 * 24 * 3600 * 1000)
  const subject: forge.pki.CertificateField[] = [{ name: 'commonName', value: request.name.trim() }]
  if (request.organization.trim()) subject.push({ name: 'organizationName', value: request.organization.trim() })
  if (request.email.trim()) subject.push({ name: 'emailAddress', value: request.email.trim() })
  certificate.setSubject(subject)
  certificate.setIssuer(subject)
  certificate.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
    { name: 'subjectKeyIdentifier' }
  ])
  certificate.sign(key, forge.md.sha256.create())
  const pkcs12 = forge.pkcs12.toPkcs12Asn1(key, [certificate], request.password, {
    algorithm: '3des',
    friendlyName: request.name.trim()
  })
  return Uint8Array.from(Buffer.from(forge.asn1.toDer(pkcs12).getBytes(), 'binary'))
}

interface Identity {
  key: forge.pki.rsa.PrivateKey
  certificate: forge.pki.Certificate
  chain: forge.pki.Certificate[]
}

function openIdentity(pkcs12: Uint8Array, password: string): Identity {
  let parsed: forge.pkcs12.Pkcs12Pfx
  try {
    parsed = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(Buffer.from(pkcs12).toString('binary')), password)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/mac|password/i.test(message)) throw new Error('That password isn’t correct. Try again.')
    throw new Error('This file isn’t a digital ID. Choose a .pfx or .p12 file.')
  }
  const keys = parsed.getBags({ bagType: forge.pki.oids['pkcs8ShroudedKeyBag'] })[forge.pki.oids['pkcs8ShroudedKeyBag']] ?? []
  const plain = parsed.getBags({ bagType: forge.pki.oids['keyBag'] })[forge.pki.oids['keyBag']] ?? []
  const key = [...keys, ...plain][0]?.key as forge.pki.rsa.PrivateKey | undefined
  const certificates = (parsed.getBags({ bagType: forge.pki.oids['certBag'] })[forge.pki.oids['certBag']] ?? [])
    .map((bag) => bag.cert)
    .filter((cert): cert is forge.pki.Certificate => !!cert)
  if (!key || certificates.length === 0) throw new Error('This digital ID is missing its private key or certificate, so it can’t sign. Choose a different digital ID.')
  // The signer's certificate is the one that matches the private key.
  const modulus = key.n.toString(16)
  const certificate = certificates.find((cert) => (cert.publicKey as forge.pki.rsa.PublicKey).n.toString(16) === modulus) ?? certificates[0]
  return { key, certificate, chain: certificates }
}

const field = (certificate: forge.pki.Certificate, name: string, issuer = false): string =>
  String((issuer ? certificate.issuer : certificate.subject).getField(name)?.value ?? '')

function describeCertificate(certificate: forge.pki.Certificate): CertificateInfo {
  return {
    subject: field(certificate, 'CN') || field(certificate, 'O') || 'Unnamed',
    organization: field(certificate, 'O'),
    email: field(certificate, 'E') || field(certificate, 'emailAddress'),
    issuer: field(certificate, 'CN', true) || field(certificate, 'O', true) || 'Unknown',
    notBefore: certificate.validity.notBefore.toISOString(),
    notAfter: certificate.validity.notAfter.toISOString(),
    selfSigned: certificate.isIssuer(certificate)
  }
}

export function inspectCertificate(pkcs12: Uint8Array, password: string): CertificateInfo {
  return describeCertificate(openIdentity(pkcs12, password).certificate)
}

// --- Signing ----------------------------------------------------------------

const pdfDate = (date: Date): string => {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `D:${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`
}

/** Escapes text for a PDF literal string in a content stream. */
const literal = (text: string): string => text.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?')

/** Adds an empty signature field (with a visible appearance if asked) and reserves room for the signature. */
async function addPlaceholder(pdf: Uint8Array, options: SignRequestOptions, signer: string): Promise<Uint8Array> {
  let doc: PDFDocument
  try {
    doc = await PDFDocument.load(pdf, { updateMetadata: false })
  } catch {
    throw new Error('Folio can’t sign this file as it is. If it’s password protected, remove the password first, then try again.')
  }
  const { context } = doc
  const page = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, options.page)))
  const now = new Date()

  const dictionary: Record<string, unknown> = {
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'adbe.pkcs7.detached',
    ByteRange: [0, RANGE_PLACEHOLDER, RANGE_PLACEHOLDER, RANGE_PLACEHOLDER],
    Contents: PDFHexString.of('0'.repeat(PLACEHOLDER_HEX)),
    M: PDFString.of(pdfDate(now)),
    Name: PDFString.of(literal(signer))
  }
  if (options.reason) dictionary['Reason'] = PDFString.of(literal(options.reason))
  if (options.location) dictionary['Location'] = PDFString.of(literal(options.location))
  if (options.contact) dictionary['ContactInfo'] = PDFString.of(literal(options.contact))
  const signature = context.register(context.obj(dictionary as never))

  let rect = [0, 0, 0, 0]
  let appearance: PDFRef | undefined
  if (options.rect) {
    const { width: pageWidth, height: pageHeight } = page.getSize()
    const left = Math.max(0, options.rect.x)
    const top = Math.max(0, options.rect.y)
    const width = Math.min(options.rect.width, pageWidth - left)
    const height = Math.min(options.rect.height, pageHeight - top)
    rect = [left, pageHeight - top - height, left + width, pageHeight - top]
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const size = Math.max(6, Math.min(10, height / 5))
    const lines = [`Digitally signed by ${signer}`, `Date: ${now.toISOString().slice(0, 19).replace('T', ' ')} UTC`]
    if (options.reason) lines.push(`Reason: ${options.reason}`)
    if (options.location) lines.push(`Location: ${options.location}`)
    const text = lines
      .map((line, index) => `BT /Helv ${size} Tf 4 ${height - size - 3 - index * (size + 2)} Td (${literal(line)}) Tj ET`)
      .join('\n')
    appearance = context.register(
      context.stream(`q 0.4 0.4 0.4 RG 0.75 w 0.5 0.5 ${width - 1} ${height - 1} re S Q\n${text}`, {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, width, height],
        Resources: { Font: { Helv: font.ref } }
      })
    )
  }

  const widget = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      T: PDFString.of(options.fieldName || `Signature${Date.now() % 100000}`),
      F: 132,
      Rect: rect,
      P: page.ref,
      V: signature,
      ...(appearance ? { AP: { N: appearance } } : {})
    })
  )
  const annotations = page.node.Annots() ?? context.obj([])
  annotations.push(widget)
  page.node.set(PDFName.of('Annots'), annotations)

  let form = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict)
  if (!form) {
    form = context.obj({ Fields: [] })
    doc.catalog.set(PDFName.of('AcroForm'), context.register(form))
  }
  const fields = form.lookup(PDFName.of('Fields'), PDFArray)
  fields.push(widget)
  // Signatures exist, and the file may only be appended to.
  form.set(PDFName.of('SigFlags'), context.obj(3))
  return doc.save({ useObjectStreams: false })
}


/** A PDF with an empty signature reserved in it, and the bytes the signature has to cover. */
export interface PreparedSignature {
  file: Buffer
  /** Where the `<` that opens the signature's hex string is in `file`. */
  start: number
  /** Every byte of `file` except the reserved space. */
  signed: Buffer
}

/** Reserves room for a signature and fixes the byte ranges around it. */
export async function prepareSignature(pdf: Uint8Array, options: SignRequestOptions, signer: string): Promise<PreparedSignature> {
  return fixRanges(await addPlaceholder(pdf, options, signer))
}

/** Fixes the byte ranges around the space a placeholder signature reserved. */
export function fixRanges(placeholder: Uint8Array): PreparedSignature {
  const prepared = Buffer.from(placeholder)
  const text = prepared.toString('latin1')

  const contentsAt = text.lastIndexOf('/Contents <' + '0'.repeat(64))
  const rangeMatch = new RegExp(`/ByteRange\\s*\\[\\s*0\\s+${RANGE_PLACEHOLDER}\\s+${RANGE_PLACEHOLDER}\\s+${RANGE_PLACEHOLDER}\\s*\\]`).exec(text)
  if (contentsAt < 0 || !rangeMatch) throw new Error('Folio couldn’t prepare the file for signing. Try again.')
  const start = contentsAt + '/Contents '.length
  const end = start + 1 + PLACEHOLDER_HEX + 1
  const ranges = [0, start, end, prepared.length - end]
  const replacement = `/ByteRange [0 ${ranges[1]} ${ranges[2]} ${ranges[3]}]`.padEnd(rangeMatch[0].length, ' ')
  prepared.write(replacement, rangeMatch.index, 'latin1')
  return { file: prepared, start, signed: Buffer.concat([prepared.subarray(0, start), prepared.subarray(end)]) }
}

/** Puts a DER CMS signature into the reserved space. The result must be written to disk as it is. */
export function embedSignature(prepared: PreparedSignature, der: Buffer): Uint8Array {
  const hex = der.toString('hex')
  if (hex.length > PLACEHOLDER_HEX) throw new Error('This digital ID’s certificate chain is too large to fit in a signature. Use a digital ID with a shorter chain.')
  const file = Buffer.from(prepared.file)
  file.write(hex.padEnd(PLACEHOLDER_HEX, '0'), prepared.start + 1, 'latin1')
  return Uint8Array.from(file)
}

/** Signs a PDF with a digital ID. The result must be written to disk as it is. */
export async function signPdf(pdf: Uint8Array, pkcs12: Uint8Array, options: SignRequestOptions): Promise<Uint8Array> {
  const identity = openIdentity(pkcs12, options.password)
  const signer = describeCertificate(identity.certificate).subject
  const prepared = await prepareSignature(pdf, options, signer)

  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(prepared.signed.toString('binary'))
  for (const certificate of identity.chain) p7.addCertificate(certificate)
  p7.addSigner({
    key: identity.key,
    certificate: identity.certificate,
    digestAlgorithm: SHA256,
    authenticatedAttributes: [
      { type: forge.pki.oids['contentType'], value: forge.pki.oids['data'] },
      { type: forge.pki.oids['messageDigest'] },
      { type: forge.pki.oids['signingTime'], value: new Date() as unknown as string }
    ]
  })
  p7.sign({ detached: true })
  return embedSignature(prepared, Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary'))
}

// --- Verifying --------------------------------------------------------------

const ASN1 = forge.asn1
const HASHES: Record<string, string> = {
  [forge.pki.oids['sha1']]: 'sha1',
  [forge.pki.oids['sha256']]: 'sha256',
  [forge.pki.oids['sha384']]: 'sha384',
  [forge.pki.oids['sha512']]: 'sha512'
}
const SUBJECT_KEY_IDENTIFIER = '2.5.29.14'

const bin = (text: string): Buffer => Buffer.from(text, 'binary')
const derOf = (node: forge.asn1.Asn1): Buffer => bin(ASN1.toDer(node).getBytes())

function attribute(attributes: forge.asn1.Asn1[], oid: string): forge.asn1.Asn1 | undefined {
  for (const entry of attributes) {
    const value = entry.value as forge.asn1.Asn1[]
    if (ASN1.derToOid(value[0].value as string) === oid) return (value[1].value as forge.asn1.Asn1[])[0]
  }
  return undefined
}

function pdfString(text: string, key: string): string {
  const match = new RegExp(`/${key}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)`).exec(text)
  if (!match) return ''
  const raw = match[1]
  if (raw.startsWith('<')) {
    const hex = raw.slice(1, -1).replace(/\s/g, '')
    const bytes = Buffer.from(hex, 'hex')
    return bytes[0] === 0xfe && bytes[1] === 0xff ? bytes.subarray(2).swap16().toString('utf16le') : bytes.toString('latin1')
  }
  return raw.slice(1, -1).replace(/\\([\\()])/g, '$1')
}

/** The number of the object that starts at `at` (the position of its " obj"), or null. */
const objectNumberAt = (text: string, at: number): number | null => {
  const found = /(\d+)\s+\d+$/.exec(text.slice(Math.max(0, at - 24), at))
  return found ? Number(found[1]) : null
}

/** The value of one field in a name Node wrote as "KEY=value" lines. */
const nameField = (name: string, ...keys: string[]): string => {
  for (const key of keys) {
    const line = name.split('\n').find((candidate) => candidate.startsWith(`${key}=`))
    if (line) return line.slice(key.length + 1)
  }
  return ''
}

function describeX509(certificate: X509Certificate): CertificateInfo {
  return {
    subject: nameField(certificate.subject, 'CN', 'O') || 'Unnamed',
    organization: nameField(certificate.subject, 'O'),
    email: nameField(certificate.subject, 'emailAddress', 'E'),
    issuer: nameField(certificate.issuer, 'CN', 'O') || 'Unknown',
    notBefore: new Date(certificate.validFrom).toISOString(),
    notAfter: new Date(certificate.validTo).toISOString(),
    selfSigned: certificate.subject === certificate.issuer
  }
}

/** The certificate a SignerInfo names, by issuer and serial number or by key identifier. */
function findSigner(signerInfo: forge.asn1.Asn1[], certificates: { der: Buffer; x509: X509Certificate }[]): { der: Buffer; x509: X509Certificate } | undefined {
  const identifier = signerInfo[1]
  if (identifier.tagClass === ASN1.Class.CONTEXT_SPECIFIC) {
    const keyId = bin(identifier.value as string)
    return certificates.find((cert) => {
      const extension = certificateParts(cert.der).extensions.get(SUBJECT_KEY_IDENTIFIER)
      return extension !== undefined && (parseDer(extension).value as string) === keyId.toString('binary')
    })
  }
  const [issuer, serialNode] = identifier.value as forge.asn1.Asn1[]
  const serial = forge.util.bytesToHex(serialNode.value as string).replace(/^0+(?=.)/, '')
  const issuerDer = derOf(issuer)
  const sameSerial = certificates.filter((cert) => certificateParts(cert.der).serial === serial)
  return sameSerial.find((cert) => certificateParts(cert.der).issuer.equals(issuerDer)) ?? sameSerial[0]
}

/** Checks every digital signature in a PDF: that the signed bytes are unchanged, the signature is genuine, and whether a trusted certificate authority vouches for the signer. */
export async function verifySignatures(pdf: Uint8Array, trust?: TrustContext, hints: SignatureHint[] = []): Promise<SignatureReport[]> {
  const buffer = Buffer.from(pdf)
  const text = buffer.toString('latin1')
  // In a protected file every text string is encrypted, so what the signature says about itself cannot be read here: the caller supplies it from an unprotected copy.
  const protectedFile = /\/Encrypt\s*(?:<<|\d+\s+\d+\s+R)/.test(text)
  const reports: SignatureReport[] = []
  const pattern = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g
  for (const match of text.matchAll(pattern)) {
    const [a, b, c, d] = match.slice(1).map(Number)
    // The dictionary the range belongs to, for the text fields next to it.
    const dictionaryStart = Math.max(0, text.lastIndexOf('<<', match.index))
    const around = text.slice(dictionaryStart, Math.min(text.length, c + 800))
    // The whole signature object, which also holds the /Reference that makes a signature certify the document.
    const objectStart = Math.max(0, text.lastIndexOf(' obj', match.index))
    const objectText = text.slice(objectStart, Math.max(match.index, text.indexOf('endobj', match.index)))
    const certified = /\/DocMDP\b/.test(objectText) ? Number(/\/P\s+([123])\b/.exec(objectText)?.[1] ?? 2) : null
    // The form field that holds this signature: the object whose /V points at the signature object (the last one, as updates are appended).
    let fieldName = ''
    let fieldObjectId: number | null = null
    const signatureObject = objectNumberAt(text, objectStart)
    if (signatureObject !== null) {
      const holders = [...text.matchAll(new RegExp(`/V\\s+${signatureObject}\\s+\\d+\\s+R\\b`, 'g'))]
      const holder = holders[holders.length - 1]
      if (holder) {
        const holderStart = text.lastIndexOf(' obj', holder.index)
        fieldObjectId = objectNumberAt(text, holderStart)
        fieldName = pdfString(text.slice(holderStart, text.indexOf('endobj', holder.index)), 'T')
      }
    }
    const hint = hints.find((candidate) => candidate.fieldObjectId === fieldObjectId)
    const own = (key: string): string => (protectedFile ? '' : pdfString(around, key))
    const base: SignatureReport = {
      fieldName: hint ? hint.fieldName : protectedFile ? '' : fieldName,
      fieldObjectId,
      signer: 'Unknown',
      issuer: '',
      signedAt: null,
      reason: hint ? hint.reason : own('Reason'),
      location: hint ? hint.location : own('Location'),
      status: 'invalid',
      wholeFile: a === 0 && c + d === buffer.length,
      selfSigned: false,
      notBefore: '',
      notAfter: '',
      message: '',
      trust: UNCHECKED,
      certification: certified as SignatureReport['certification']
    }
    try {
      if (a !== 0 || b <= 0 || c < b || c + d > buffer.length) throw new Error('This signature is damaged or in a format Folio can’t read.')
      const gap = buffer.subarray(b, c).toString('latin1')
      const hex = /^<([0-9A-Fa-f]*)>$/.exec(gap.trim())?.[1]
      if (!hex) throw new Error('This signature has no data, so Folio can’t check it.')
      const asn1 = ASN1.fromDer(Buffer.from(hex, 'hex').toString('binary'), { strict: false, parseAllBytes: false } as never)

      // ContentInfo { signedData, [0] SignedData { version, digestAlgorithms, content, [0] certificates, [1] crls, signerInfos } }
      const signedData = ((asn1.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0]
      const parts = signedData.value as forge.asn1.Asn1[]
      const certificates = parts
        .filter((part) => part.tagClass === ASN1.Class.CONTEXT_SPECIFIC && part.type === 0)
        .flatMap((part) => (part.value as forge.asn1.Asn1[]).filter((node) => node.type === ASN1.Type.SEQUENCE).map(derOf))
        .flatMap((der) => {
          try {
            return [{ der, x509: new X509Certificate(der) }]
          } catch {
            return []
          }
        })
      const signerInfo = (parts[parts.length - 1].value as forge.asn1.Asn1[])[0].value as forge.asn1.Asn1[]
      const signerCertificate = findSigner(signerInfo, certificates) ?? certificates[0]
      if (!signerCertificate) throw new Error('This signature doesn’t include the signer’s certificate, so Folio can’t check it.')
      const described = describeX509(signerCertificate.x509)
      Object.assign(base, described, { signer: described.subject })

      const digestOid = ASN1.derToOid(((signerInfo[2].value as forge.asn1.Asn1[])[0].value as string))
      const hashName = HASHES[digestOid]
      if (!hashName) throw new Error('This signature uses a method Folio can’t check yet.')
      const attributesNode = signerInfo.find((part) => part.tagClass === ASN1.Class.CONTEXT_SPECIFIC && part.type === 0)
      const encryptedDigest = signerInfo.filter((part) => part.tagClass === ASN1.Class.UNIVERSAL && part.type === ASN1.Type.OCTETSTRING).pop()
      if (!encryptedDigest) throw new Error('This signature is incomplete, so Folio can’t check it.')

      // 1. The document and signature: signedAttrs is optional in CMS (RFC 5652); without it the signature
      // covers the byte-range content directly.
      const attributes = attributesNode ? (attributesNode.value as forge.asn1.Asn1[]) : []
      let documentIntact: boolean
      let signatureGenuine: boolean
      if (attributesNode) {
        // The document: its hash must be the one the signer signed.
        const digest = createHash(hashName).update(buffer.subarray(a, a + b)).update(buffer.subarray(c, c + d)).digest()
        const expected = attribute(attributes, forge.pki.oids['messageDigest'])?.value as string | undefined
        documentIntact = expected !== undefined && bin(expected).equals(digest)

        // The signature: the signed attributes must verify with the signer's public key (RSA or ECDSA).
        const set = ASN1.create(ASN1.Class.UNIVERSAL, ASN1.Type.SET, true, attributes)
        signatureGenuine = verifyRaw(hashName, signerCertificate.x509.publicKey, derOf(set), bin(encryptedDigest.value as string))
      } else {
        const signedContent = Buffer.concat([buffer.subarray(a, a + b), buffer.subarray(c, c + d)])
        signatureGenuine = verifyRaw(hashName, signerCertificate.x509.publicKey, signedContent, bin(encryptedDigest.value as string))
        documentIntact = signatureGenuine
      }

      let signedAt: Date | null = null
      const signingTime = attribute(attributes, forge.pki.oids['signingTime'])
      if (signingTime && typeof signingTime.value === 'string') {
        signedAt = signingTime.type === ASN1.Type.UTCTIME ? ASN1.utcTimeToDate(signingTime.value) : ASN1.generalizedTimeToDate(signingTime.value)
        base.signedAt = signedAt.toISOString()
      }
      // Without a signing-time attribute (Aadhaar letters have none) the signature's own /M date is what a reader goes by.
      if (!signedAt) {
        signedAt = hint ? (hint.signedAt ? new Date(hint.signedAt) : null) : protectedFile ? null : parsePdfDate(pdfString(objectText, 'M'))
        if (signedAt && Number.isNaN(signedAt.getTime())) signedAt = null
        if (signedAt) base.signedAt = signedAt.toISOString()
      }

      // 3. Who vouches for the signer: a path to a trusted certificate, and whether anything on it was revoked.
      if (signatureGenuine && trust) {
        const embeddedCrls = [...crlsFromCms(signedData)]
        const archival = attribute(attributes, OID.revocationInfoArchival)
        if (archival) embeddedCrls.push(...crlsFromArchival(archival))
        base.trust = await evaluateTrust(
          {
            signer: signerCertificate.der,
            pool: certificates.filter((cert) => cert !== signerCertificate).map((cert) => cert.der),
            embeddedCrls,
            at: signedAt
          },
          trust
        )
      }

      if (!signatureGenuine) {
        base.status = 'invalid'
        base.message = 'The signature doesn’t match the signer’s certificate, so it can’t be trusted.'
      } else if (!documentIntact) {
        base.status = 'modified'
        base.message = 'The document was changed after it was signed.'
      } else if (!base.wholeFile) {
        base.status = 'modified'
        base.message = 'The signed content is unchanged, but something was added to the file after signing.'
      } else {
        base.status = 'valid'
        base.message = base.selfSigned && base.trust.state !== 'trusted'
          ? 'The document hasn’t changed since it was signed. The certificate is self-signed, so no one else confirms who the signer is.'
          : base.trust.state === 'trusted'
            ? `The document hasn’t changed since it was signed, and the signer’s certificate is trusted.`
            : base.trust.state === 'failed'
              ? `The document hasn’t changed since it was signed, but the signer’s certificate has a problem: ${base.trust.problems[0]}`
              : 'The document hasn’t changed since it was signed, but none of your trusted certificates vouches for the signer yet. Add the signer’s certificate to trust it.'
      }
    } catch (error) {
      base.status = 'unsupported'
      base.message = error instanceof Error ? error.message : String(error)
    }
    reports.push(base)
  }
  return reports
}
