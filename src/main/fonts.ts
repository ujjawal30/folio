import { open, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { SystemFont } from '@shared/ipc'

// The fonts installed in Windows, for the text editor's font list. A font is listed only when its outlines are
// TrueType (what PDFium can embed as it is) and its name table can be read.

const FONT_FOLDERS = (): string[] =>
  [process.env.WINDIR ? join(process.env.WINDIR, 'Fonts') : '', process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts') : ''].filter(
    (folder) => folder !== ''
  )

interface Entry extends SystemFont {
  path: string
}

let cache: Entry[] | null = null
let pending: Promise<Entry[]> | null = null

const decodeUtf16 = (bytes: Buffer): string => {
  let out = ''
  for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode(bytes.readUInt16BE(i))
  return out
}

/** Reads the family and style names of one font file, or null if it is not a TrueType font that can be used. */
async function describe(path: string): Promise<Omit<Entry, 'id'> | null> {
  const file = await open(path, 'r')
  try {
    const header = Buffer.alloc(12)
    await file.read(header, 0, 12, 0)
    const version = header.readUInt32BE(0)
    // 0x00010000 and 'true' are TrueType outlines; 'OTTO' (CFF) and 'ttcf' (collections) are left out.
    if (version !== 0x00010000 && version !== 0x74727565) return null
    const count = header.readUInt16BE(4)
    if (count < 1 || count > 64) return null
    const directory = Buffer.alloc(count * 16)
    await file.read(directory, 0, directory.length, 12)
    const tables = new Map<string, { offset: number; length: number }>()
    for (let i = 0; i < count; i++) {
      tables.set(directory.toString('latin1', i * 16, i * 16 + 4), { offset: directory.readUInt32BE(i * 16 + 8), length: directory.readUInt32BE(i * 16 + 12) })
    }
    const name = tables.get('name')
    if (!name || name.length > 1_000_000) return null
    const data = Buffer.alloc(name.length)
    await file.read(data, 0, name.length, name.offset)
    const records = data.readUInt16BE(2)
    const strings = data.readUInt16BE(4)
    const found = new Map<number, string>()
    for (let i = 0; i < records; i++) {
      const at = 6 + i * 12
      if (at + 12 > data.length) break
      const platform = data.readUInt16BE(at)
      const id = data.readUInt16BE(at + 6)
      const length = data.readUInt16BE(at + 8)
      const offset = data.readUInt16BE(at + 10)
      if (id !== 1 && id !== 2 && id !== 6) continue
      const raw = data.subarray(strings + offset, strings + offset + length)
      const text = platform === 3 || platform === 0 ? decodeUtf16(raw) : raw.toString('latin1')
      // Windows names win over the older Macintosh ones.
      if (platform === 3 || !found.has(id)) found.set(id, text.trim())
    }
    const family = found.get(1)
    if (!family) return null
    const style = (found.get(2) ?? '').toLowerCase()
    let bold = /bold/.test(style)
    let italic = /italic|oblique/.test(style)
    // The style flags in the font's own tables are more dependable than its style name (Georgia and Segoe UI name every face "Regular").
    const head = tables.get('head')
    if (head && head.length >= 46) {
      const mac = Buffer.alloc(2)
      await file.read(mac, 0, 2, head.offset + 44)
      bold ||= (mac.readUInt16BE(0) & 1) !== 0
      italic ||= (mac.readUInt16BE(0) & 2) !== 0
    }
    const os2 = tables.get('OS/2')
    if (os2 && os2.length >= 64) {
      const selection = Buffer.alloc(2)
      await file.read(selection, 0, 2, os2.offset + 62)
      italic ||= (selection.readUInt16BE(0) & 1) !== 0
      bold ||= (selection.readUInt16BE(0) & 32) !== 0
    }
    return { path, family, bold, italic, postscript: found.get(6) ?? '' }
  } finally {
    await file.close()
  }
}

async function scan(): Promise<Entry[]> {
  const entries: Entry[] = []
  for (const folder of FONT_FOLDERS()) {
    let names: string[]
    try {
      names = await readdir(folder)
    } catch {
      continue
    }
    for (const name of names) {
      if (!/\.ttf$/i.test(name)) continue
      try {
        const described = await describe(join(folder, name))
        if (described) entries.push({ ...described, id: entries.length })
      } catch {
        // An unreadable file is simply not offered.
      }
    }
  }
  entries.sort((a, b) => a.family.localeCompare(b.family) || Number(a.bold) - Number(b.bold) || Number(a.italic) - Number(b.italic))
  entries.forEach((entry, index) => (entry.id = index))
  return entries
}

async function entries(): Promise<Entry[]> {
  if (cache) return cache
  pending ??= scan().then((list) => (cache = list))
  return pending
}

export async function listSystemFonts(): Promise<SystemFont[]> {
  return (await entries()).map(({ id, family, bold, italic, postscript }) => ({ id, family, bold, italic, postscript }))
}

/** The bytes of a font from the list. Only a listed font can be read, never an arbitrary path. */
export async function readSystemFont(id: unknown): Promise<Uint8Array | null> {
  const list = await entries()
  const entry = typeof id === 'number' ? list[id] : undefined
  if (!entry) return null
  return new Uint8Array(await readFile(entry.path))
}
