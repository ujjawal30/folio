import { X509Certificate, createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TrustedCertificate } from '@shared/ipc'
import { acrobatAnchors, isAcrobatTrustList } from './acrobat'
import { certificatesFromCms, certificatesFromPem } from './der'

// The certificates the user trusts as anchors for checking signatures, kept in one JSON file. Like Acrobat's,
// an anchor may be a root or an intermediate: a path that reaches any of them counts as trusted.

export type AnchorKind = TrustedCertificate['kind']

interface StoredAnchor {
  der: string
  kind: AnchorKind
  label: string
}

export interface Anchor {
  sha256: string
  der: Buffer
  x509: X509Certificate
  kind: AnchorKind
  label: string
}

export const sha256 = (der: Buffer): string => createHash('sha256').update(der).digest('hex')

/** The common name (or organisation) in a name Node wrote as one "KEY=value" per line. */
export function commonName(name: string): string {
  const lines = name.split('\n')
  const find = (key: string): string | undefined => lines.find((line) => line.startsWith(`${key}=`))?.slice(key.length + 1)
  return find('CN') ?? find('O') ?? lines[0] ?? ''
}

/** What a user-facing label says about where an anchor came from. */
export const sourceName = (anchor: Pick<Anchor, 'kind' | 'label'>): string =>
  anchor.kind === 'acrobat' ? 'the list Adobe Acrobat keeps on this PC' : anchor.kind === 'file' ? anchor.label : 'a certificate you trusted'

export class TrustStore {
  private anchors = new Map<string, Anchor>()
  private bySubject = new Map<string, Anchor[]>()
  online = true

  constructor(readonly dir: string) {}

  private get file(): string {
    return join(this.dir, 'anchors.json')
  }

  async load(): Promise<void> {
    this.anchors.clear()
    this.bySubject.clear()
    let parsed: { online?: boolean; anchors?: StoredAnchor[] }
    try {
      parsed = JSON.parse(await readFile(this.file, 'utf8'))
    } catch {
      return
    }
    this.online = parsed.online !== false
    for (const stored of parsed.anchors ?? []) this.index(Buffer.from(stored.der, 'base64'), stored.kind, stored.label)
  }

  private index(der: Buffer, kind: AnchorKind, label: string): boolean {
    let x509: X509Certificate
    try {
      x509 = new X509Certificate(der)
    } catch {
      return false
    }
    const id = sha256(der)
    const existing = this.anchors.get(id)
    // What the user did by hand wins over a bulk import, so removing the import leaves it.
    if (existing && (existing.kind === 'user' || kind !== 'user')) return false
    const anchor: Anchor = { sha256: id, der, x509, kind, label }
    this.anchors.set(id, anchor)
    const list = this.bySubject.get(x509.subject) ?? []
    this.bySubject.set(x509.subject, [...list.filter((a) => a.sha256 !== id), anchor])
    return true
  }

  private async save(): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const anchors: StoredAnchor[] = [...this.anchors.values()].map((a) => ({
      der: a.der.toString('base64'),
      kind: a.kind,
      label: a.label
    }))
    const temporary = `${this.file}.tmp`
    await writeFile(temporary, JSON.stringify({ version: 1, online: this.online, anchors }))
    await rename(temporary, this.file)
  }

  get(id: string): Anchor | undefined {
    return this.anchors.get(id)
  }

  /** Anchors whose subject is exactly this name (the way Node writes it). */
  withSubject(subject: string): Anchor[] {
    return this.bySubject.get(subject) ?? []
  }

  get size(): number {
    return this.anchors.size
  }

  list(): TrustedCertificate[] {
    return [...this.anchors.values()].map((a) => ({
      sha256: a.sha256,
      subject: commonName(a.x509.subject),
      issuer: commonName(a.x509.issuer),
      notAfter: new Date(a.x509.validTo).toISOString(),
      kind: a.kind,
      label: a.label
    }))
  }

  async add(certificates: Buffer[], kind: AnchorKind, label: string): Promise<{ added: number; skipped: number }> {
    let added = 0
    for (const der of certificates) if (this.index(der, kind, label)) added++
    if (added > 0) await this.save()
    return { added, skipped: certificates.length - added }
  }

  async remove(id: string): Promise<void> {
    const anchor = this.anchors.get(id)
    if (!anchor) return
    this.anchors.delete(id)
    this.bySubject.set(anchor.x509.subject, (this.bySubject.get(anchor.x509.subject) ?? []).filter((a) => a.sha256 !== id))
    await this.save()
  }

  async setOnline(online: boolean): Promise<void> {
    this.online = online
    await this.save()
  }
}

/** Certificates held by a file: PEM, a single DER certificate, a PKCS#7 bundle, or Acrobat's trust list. */
export function certificatesInFile(bytes: Uint8Array): Buffer[] {
  if (isAcrobatTrustList(bytes)) return acrobatAnchors(bytes)
  const buffer = Buffer.from(bytes)
  const pem = certificatesFromPem(buffer.toString('latin1'))
  if (pem.length > 0) return pem
  try {
    return [new X509Certificate(buffer).raw]
  } catch {
    // Not a lone certificate.
  }
  try {
    return certificatesFromCms(buffer)
  } catch {
    return []
  }
}
