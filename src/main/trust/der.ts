import { createVerify, verify as cryptoVerify, type KeyObject } from 'node:crypto'
import forge from 'node-forge'

// Just enough ASN.1 to read what Node's X509Certificate does not show (CRL distribution points, the raw
// names), to read CRLs, and to pull certificates out of a CMS structure. node-forge's certificate parser is
// not used because it only understands RSA keys, and many certificate authorities sign with ECDSA.

const ASN1 = forge.asn1
type Node = forge.asn1.Asn1

const children = (node: Node): Node[] => (Array.isArray(node.value) ? (node.value as Node[]) : [])
const oidOf = (node: Node): string => ASN1.derToOid(node.value as string)
const bin = (text: string): Buffer => Buffer.from(text, 'binary')
const derOf = (node: Node): Buffer => bin(ASN1.toDer(node).getBytes())

export function parse(der: Buffer): Node {
  return ASN1.fromDer(forge.util.createBuffer(der.toString('binary')), { strict: false, parseAllBytes: false } as never)
}

export const OID = {
  crlDistributionPoints: '2.5.29.31',
  deltaCrlIndicator: '2.5.29.27',
  reasonCode: '2.5.29.21',
  revocationInfoArchival: '1.2.840.113583.1.1.8'
} as const

// --- Certificates -----------------------------------------------------------

export interface CertificateParts {
  issuer: Buffer
  subject: Buffer
  serial: string
  extensions: Map<string, Buffer>
}

/** The raw issuer and subject names, the serial number and the extension values of a certificate. */
export function certificateParts(der: Buffer): CertificateParts {
  const tbs = children(parse(der))[0]
  const fields = children(tbs)
  let at = 0
  if (fields[at].tagClass === ASN1.Class.CONTEXT_SPECIFIC && fields[at].type === 0) at++ // [0] version
  const serial = forge.util.bytesToHex(fields[at++].value as string).replace(/^0+(?=.)/, '')
  at++ // signature algorithm
  const issuer = derOf(fields[at++])
  at++ // validity
  const subject = derOf(fields[at++])
  const extensions = new Map<string, Buffer>()
  const list = fields.find((field) => field.tagClass === ASN1.Class.CONTEXT_SPECIFIC && field.type === 3)
  for (const extension of children(list ? children(list)[0] : ({ value: [] } as unknown as Node))) {
    const parts = children(extension)
    extensions.set(oidOf(parts[0]), bin(parts[parts.length - 1].value as string))
  }
  return { issuer, subject, serial, extensions }
}

/** http(s) addresses of the CRL distribution points in a certificate. */
export function crlAddresses(parts: CertificateParts): string[] {
  const extension = parts.extensions.get(OID.crlDistributionPoints)
  if (!extension) return []
  const found: string[] = []
  const walk = (node: Node): void => {
    if (node.tagClass === ASN1.Class.CONTEXT_SPECIFIC && node.type === 6 && typeof node.value === 'string') {
      if (/^https?:\/\//i.test(node.value)) found.push(node.value)
      return
    }
    children(node).forEach(walk)
  }
  walk(parse(extension))
  return found
}

/** DER certificates found in a CMS SignedData (a .p7b/.p7c file, or a signature). */
export function certificatesFromCms(der: Buffer): Buffer[] {
  const signedData = children(children(parse(der))[1])[0]
  const set = children(signedData).find((part) => part.tagClass === ASN1.Class.CONTEXT_SPECIFIC && part.type === 0)
  return set ? children(set).filter((node) => node.type === ASN1.Type.SEQUENCE).map(derOf) : []
}

/** CRLs carried in a CMS SignedData (`crls [1]`). */
export function crlsFromCms(signedData: Node): Buffer[] {
  const set = children(signedData).find((part) => part.tagClass === ASN1.Class.CONTEXT_SPECIFIC && part.type === 1)
  return set ? children(set).filter((node) => node.type === ASN1.Type.SEQUENCE).map(derOf) : []
}

/** The CRLs inside an adbe-revocationInfoArchival attribute value (Adobe's way of embedding revocation data in a signature). */
export function crlsFromArchival(value: Node): Buffer[] {
  const crls = children(value).find((part) => part.tagClass === ASN1.Class.CONTEXT_SPECIFIC && part.type === 0)
  return crls ? children(children(crls)[0] ?? ({ value: [] } as unknown as Node)).map(derOf) : []
}

export function certificatesFromPem(text: string): Buffer[] {
  const found: Buffer[] = []
  for (const match of text.matchAll(/-----BEGIN (?:X509 |TRUSTED )?CERTIFICATE-----([\s\S]*?)-----END (?:X509 |TRUSTED )?CERTIFICATE-----/g)) {
    found.push(Buffer.from(match[1].replace(/\s+/g, ''), 'base64'))
  }
  return found
}

// --- Signature algorithms ---------------------------------------------------

const SIGNATURE_HASH: Record<string, string> = {
  '1.2.840.113549.1.1.5': 'sha1',
  '1.2.840.113549.1.1.14': 'sha224',
  '1.2.840.113549.1.1.11': 'sha256',
  '1.2.840.113549.1.1.12': 'sha384',
  '1.2.840.113549.1.1.13': 'sha512',
  '1.2.840.10045.4.1': 'sha1',
  '1.2.840.10045.4.3.1': 'sha224',
  '1.2.840.10045.4.3.2': 'sha256',
  '1.2.840.10045.4.3.3': 'sha384',
  '1.2.840.10045.4.3.4': 'sha512'
}

/** Checks a signature made with RSA (PKCS#1 v1.5) or ECDSA; throws for anything else (RSA-PSS, EdDSA are not handled). */
export function verifyRaw(hash: string, key: KeyObject, data: Buffer, signature: Buffer): boolean {
  if (key.asymmetricKeyType === 'rsa') return createVerify(hash).update(data).verify(key, signature)
  if (key.asymmetricKeyType === 'ec') return cryptoVerify(hash, data, { key, dsaEncoding: 'der' }, signature)
  throw new Error(`This signature uses a ${key.asymmetricKeyType ?? 'unknown'} key, which Folio doesn’t support yet.`)
}

export function hashForSignatureAlgorithm(oid: string): string {
  const hash = SIGNATURE_HASH[oid]
  if (!hash) throw new Error(`This signature uses an algorithm Folio doesn’t support yet (${oid}).`)
  return hash
}

// --- CRLs -------------------------------------------------------------------

export interface Crl {
  tbs: Buffer
  issuer: Buffer
  signatureAlgorithm: string
  signature: Buffer
  thisUpdate: Date
  nextUpdate: Date | null
  /** Serial number (hex, no leading zeros) to when it was revoked and why. */
  revoked: Map<string, { at: Date; reason: number | null }>
  delta: boolean
}

const asTime = (node: Node): Date =>
  node.type === ASN1.Type.UTCTIME ? ASN1.utcTimeToDate(node.value as string) : ASN1.generalizedTimeToDate(node.value as string)
const isTime = (node: Node): boolean => node.tagClass === ASN1.Class.UNIVERSAL && (node.type === ASN1.Type.UTCTIME || node.type === ASN1.Type.GENERALIZEDTIME)

export function parseCrl(der: Buffer): Crl {
  const list = children(parse(der))
  const tbs = list[0]
  const fields = children(tbs)
  let at = 0
  if (fields[at].type === ASN1.Type.INTEGER) at++ // version
  at++ // signature algorithm inside the TBS
  const issuer = derOf(fields[at++])
  const thisUpdate = asTime(fields[at++])
  const nextUpdate = fields[at] && isTime(fields[at]) ? asTime(fields[at++]) : null
  const revoked = new Map<string, { at: Date; reason: number | null }>()
  let delta = false
  if (fields[at] && fields[at].tagClass === ASN1.Class.UNIVERSAL && fields[at].type === ASN1.Type.SEQUENCE) {
    for (const entry of children(fields[at++])) {
      const parts = children(entry)
      let reason: number | null = null
      const extensions = parts[2] ? children(parts[2]) : []
      for (const extension of extensions) {
        const items = children(extension)
        if (oidOf(items[0]) === OID.reasonCode) {
          const value = parse(bin(items[items.length - 1].value as string))
          reason = (value.value as string).charCodeAt(0)
        }
      }
      revoked.set(forge.util.bytesToHex(parts[0].value as string).replace(/^0+(?=.)/, ''), { at: asTime(parts[1]), reason })
    }
  }
  const extensionList = fields[at]
  if (extensionList && extensionList.tagClass === ASN1.Class.CONTEXT_SPECIFIC) {
    for (const extension of children(children(extensionList)[0])) {
      if (oidOf(children(extension)[0]) === OID.deltaCrlIndicator) delta = true
    }
  }
  const signatureValue = list[2]
  const contents = (signatureValue as unknown as { bitStringContents?: string }).bitStringContents ?? (signatureValue.value as string)
  return {
    tbs: derOf(tbs),
    issuer,
    signatureAlgorithm: oidOf(children(list[1])[0]),
    signature: bin(contents.slice(1)),
    thisUpdate,
    nextUpdate,
    revoked,
    delta
  }
}
