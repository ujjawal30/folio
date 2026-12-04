import { app } from 'electron'
import { existsSync, statSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { RecentFile } from '@shared/ipc'

const MAX_RECENTS = 40
const MAX_THUMBNAIL_LENGTH = 200_000

let cache: RecentFile[] | null = null

function sizeOf(path: string): number | undefined {
  try {
    return statSync(path).size
  } catch {
    return undefined
  }
}

function storePath(): string {
  return join(app.getPath('userData'), 'recents.json')
}

async function load(): Promise<RecentFile[]> {
  if (cache) return cache
  try {
    const parsed: unknown = JSON.parse(await readFile(storePath(), 'utf8'))
    cache = Array.isArray(parsed) ? (parsed as RecentFile[]) : []
    // Files opened before sizes were recorded get theirs now.
    cache = cache.map((entry) => (entry.size === undefined ? { ...entry, size: sizeOf(entry.path) } : entry))
  } catch {
    cache = []
  }
  return cache
}

/** The write in progress. Writes go one after another: two at once shared one temp file, and the second rename failed. */
let writing: Promise<void> = Promise.resolve()

async function persist(list: RecentFile[]): Promise<RecentFile[]> {
  cache = list
  const write = writing.then(async () => {
    const tmp = `${storePath()}.tmp`
    // Write whatever the list is by now, so a queued write never puts an older list back.
    await writeFile(tmp, JSON.stringify(cache ?? list), 'utf8')
    await rename(tmp, storePath())
  })
  writing = write.catch(() => undefined)
  await write
  return list
}

function sorted(list: RecentFile[]): RecentFile[] {
  return [...list].sort((a, b) => b.openedAt - a.openedAt)
}

export async function getRecents(): Promise<RecentFile[]> {
  const list = await load()
  const present = list.filter((entry) => existsSync(entry.path))
  if (present.length !== list.length) await persist(present)
  return sorted(present)
}

export async function addRecent(path: string): Promise<RecentFile[]> {
  const list = await load()
  const existing = list.find((entry) => entry.path === path)
  const entry: RecentFile = {
    path,
    name: basename(path),
    openedAt: Date.now(),
    pinned: existing?.pinned ?? false,
    thumbnail: existing?.locked ? undefined : existing?.thumbnail,
    locked: existing?.locked,
    size: sizeOf(path)
  }
  const rest = list.filter((item) => item.path !== path)
  // Keep every pinned entry; trim only unpinned ones past the limit.
  const next = [entry, ...rest]
  let unpinned = 0
  const trimmed = sorted(next).filter((item) => item.pinned || ++unpinned <= MAX_RECENTS)
  app.addRecentDocument(path)
  return sorted(await persist(trimmed))
}

export async function removeRecent(path: string): Promise<RecentFile[]> {
  const list = await load()
  return sorted(await persist(list.filter((entry) => entry.path !== path)))
}

export async function pinRecent(path: string, pinned: boolean): Promise<RecentFile[]> {
  const list = await load()
  return sorted(
    await persist(list.map((entry) => (entry.path === path ? { ...entry, pinned } : entry)))
  )
}

export async function clearRecents(): Promise<RecentFile[]> {
  const list = await load()
  app.clearRecentDocuments()
  return sorted(await persist(list.filter((entry) => entry.pinned)))
}

export async function setThumbnail(path: string, thumbnail: string): Promise<RecentFile[]> {
  const list = await load()
  if (!thumbnail.startsWith('data:image/') || thumbnail.length > MAX_THUMBNAIL_LENGTH) {
    return sorted(list)
  }
  // A file that needs a password never keeps a picture of its first page.
  return sorted(
    await persist(list.map((entry) => (entry.path === path && !entry.locked ? { ...entry, thumbnail } : entry)))
  )
}

export async function setLocked(path: string, locked: boolean): Promise<RecentFile[]> {
  const list = await load()
  return sorted(
    await persist(
      list.map((entry) =>
        entry.path === path ? { ...entry, locked, thumbnail: locked ? undefined : entry.thumbnail } : entry
      )
    )
  )
}
