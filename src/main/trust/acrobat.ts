// Reads the list of trusted certificates Adobe Acrobat keeps for a Windows user
// (%APPDATA%\Adobe\Acrobat\DC\Security\addressbook.acrodata). It is a "%PPKLITE-2.1" file: PDF-style
// objects, each certificate in an entry as `/Cert(...)` (a literal string) or `/Cert<hex>`, next to a
// `/Trust` bit mask. Acrobat itself fills the file from Adobe's approved trust list and the EU trusted lists.
//
// Observed, not documented: every root Acrobat treats as an anchor for signatures (Adobe Root CA, CCA India 2022,
// the EU list entries) has bit 0x02 set in /Trust, and the entries without it are timestamp-only or
// intermediate helpers. So bit 0x02 is taken to mean "trusted for signatures".

export interface AcrobatEntry {
  der: Buffer
  trust: number
}

const TRUST_FOR_SIGNATURES = 0x02

/** Reads a PDF literal string starting at text[at] === '('. Returns the bytes and the index after the closing parenthesis. */
function literal(text: string, at: number): { bytes: Buffer; end: number } {
  const out: number[] = []
  let depth = 1
  let i = at + 1
  while (i < text.length) {
    const code = text.charCodeAt(i)
    if (code === 0x5c) {
      const next = text[i + 1]
      i += 2
      if (next === 'n') out.push(10)
      else if (next === 'r') out.push(13)
      else if (next === 't') out.push(9)
      else if (next === 'b') out.push(8)
      else if (next === 'f') out.push(12)
      else if (next >= '0' && next <= '7') {
        let octal = next
        if (text[i] >= '0' && text[i] <= '7') octal += text[i++]
        if (text[i] >= '0' && text[i] <= '7') octal += text[i++]
        out.push(parseInt(octal, 8) & 255)
      } else if (next === '\r') {
        if (text[i] === '\n') i++
      } else if (next !== '\n') out.push(next.charCodeAt(0))
      continue
    }
    if (code === 0x28) depth++
    else if (code === 0x29 && --depth === 0) return { bytes: Buffer.from(out), end: i + 1 }
    out.push(code)
    i++
  }
  throw new Error('Adobe Acrobat’s trusted-certificate list is damaged or in an unexpected format, so it couldn’t be imported.')
}

export function isAcrobatTrustList(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.subarray(0, 16)).toString('latin1').startsWith('%PPKLITE')
}

/** Every certificate entry in the file, with its trust mask. */
export function readAcrobatTrustList(bytes: Uint8Array): AcrobatEntry[] {
  const text = Buffer.from(bytes).toString('latin1')
  const entries: AcrobatEntry[] = []
  for (const match of text.matchAll(/\d+ 0 obj\s*<<\s*\/ABEType 1\b/g)) {
    const start = match.index
    const end = text.indexOf('endobj', start)
    if (end < 0) break
    const body = text.slice(start, end)
    let der: Buffer
    let after: string
    const literalAt = body.indexOf('/Cert(')
    if (literalAt >= 0) {
      const parsed = literal(text, start + literalAt + '/Cert'.length)
      der = parsed.bytes
      after = text.slice(parsed.end, end)
    } else {
      const hex = /\/Cert<([0-9A-Fa-f\s]+)>/.exec(body)
      if (!hex) continue
      der = Buffer.from(hex[1].replace(/\s+/g, ''), 'hex')
      after = body.slice(hex.index + hex[0].length)
    }
    const trust = Number(/\/Trust (\d+)/.exec(after)?.[1] ?? 0)
    entries.push({ der, trust })
  }
  return entries
}

/** The certificates in the file that Acrobat trusts for checking signatures. */
export function acrobatAnchors(bytes: Uint8Array): Buffer[] {
  return readAcrobatTrustList(bytes)
    .filter((entry) => (entry.trust & TRUST_FOR_SIGNATURES) !== 0)
    .map((entry) => entry.der)
}
