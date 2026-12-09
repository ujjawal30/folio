import { app } from 'electron'
import { appendFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { autoUpdater, type UpdateInfo } from 'electron-updater'
import type { UpdatePhase, UpdateStatus } from '@shared/ipc'
import { getSettings, saveSettings } from './settings'
import { describeFailure, type FailureStage } from './updateMessages'

/**
 * Keeps Folio up to date. A packaged copy looks for a newer release shortly after it starts, downloads it in the
 * background (only the changed blocks, when it can) and tells the window when it is ready. The window then asks the
 * user to restart; if they say later, the update installs the next time the app quits. Nothing here touches documents:
 * the renderer asks about unsaved changes before it calls `installUpdate`.
 */

/** Wait this long after start-up so the check never competes with opening the window and the restored tabs. */
const STARTUP_DELAY_MS = 10_000
const MAX_NOTES = 4000
const MAX_LOG_BYTES = 256 * 1024

interface Hooks {
  /** Sends the status to the window. */
  send(status: UpdateStatus): void
  /** Lets the window close for the install even with unsaved changes (the renderer already asked). */
  allowClose(): void
}

let hooks: Hooks | null = null
let status: UpdateStatus = { phase: 'unavailable', current: '', autoCheck: true }
/** True while a check the user asked for is running, so only that one reports failures. */
let manualCheck = false
let installRequests = 0

const testMode = (): boolean => !!process.env['FOLIO_TEST']

const logPath = (): string => join(app.getPath('userData'), 'update.log')

function log(level: string, message: unknown): void {
  const text = message instanceof Error ? (message.stack ?? message.message) : String(message)
  try {
    appendFileSync(logPath(), `${new Date().toISOString()} ${level} ${text}\n`)
  } catch {
    // Logging must never get in the way.
  }
}

/** The phase right now (events change it while an await is pending, which a narrowed `status.phase` would not show). */
const currentPhase = (): UpdatePhase => status.phase

function emit(): void {
  hooks?.send(status)
}

/** Replaces the status (so fields of an earlier phase do not linger) and tells the window. */
function set(phase: UpdatePhase, extra: Partial<UpdateStatus> = {}): void {
  status = {
    phase,
    current: status.current,
    autoCheck: status.autoCheck,
    ...(status.checkedAt === undefined ? {} : { checkedAt: status.checkedAt }),
    ...extra
  }
  emit()
}

/** Release notes arrive as the HTML of the GitHub release (or a list of per-version notes); show them as text. */
export function plainNotes(info: Pick<UpdateInfo, 'releaseNotes'>): string | undefined {
  const raw = info.releaseNotes
  const html = Array.isArray(raw) ? raw.map((entry) => entry.note ?? '').join('\n') : (raw ?? '')
  const text = html
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*(br|\/p|\/div|\/h[1-6]|\/ul|\/ol)[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!text) return undefined
  return text.length > MAX_NOTES ? `${text.slice(0, MAX_NOTES).trimEnd()}…` : text
}

function failed(error: unknown): void {
  log('error', error)
  // A failed download after a restart prompt is already showing must not take the prompt away.
  if (status.phase === 'ready') return
  const stage: FailureStage = status.phase === 'downloading' ? 'download' : 'check'
  const wasManual = manualCheck
  manualCheck = false
  // The check at start-up is quiet: no popup, no toast. About still says which step failed, so it never claims
  // "Not checked yet" after a try. A check the user asked for reports what went wrong.
  if (wasManual) set('error', { message: describeFailure(error, stage), checkedAt: Date.now() })
  else set('idle', { quietFailure: stage })
}

function wireEvents(): void {
  autoUpdater.on('checking-for-update', () => {
    if (status.phase !== 'downloading' && status.phase !== 'ready') set('checking')
  })
  autoUpdater.on('update-available', (info) => {
    log('info', `update available: ${info.version}`)
    set('downloading', { version: info.version, percent: 0, notes: plainNotes(info), checkedAt: Date.now() })
  })
  autoUpdater.on('update-not-available', () => {
    manualCheck = false
    set('idle', { upToDate: true, checkedAt: Date.now() })
  })
  autoUpdater.on('download-progress', (progress) => {
    if (status.phase !== 'downloading') return
    // Progress events are frequent; only the whole-percent changes are worth sending.
    const percent = Math.min(100, Math.floor(progress.percent))
    if (percent !== status.percent) {
      status = { ...status, percent }
      emit()
    }
  })
  autoUpdater.on('update-downloaded', (info) => {
    log('info', `update downloaded: ${info.version}`)
    manualCheck = false
    set('ready', { version: info.version, notes: plainNotes(info) ?? status.notes, checkedAt: Date.now() })
  })
  autoUpdater.on('error', (error) => failed(error))
}

/** Sets the updater up. Packaged copies only; a dev run or the test harness reports 'unavailable'. */
export function initUpdater(sendTo: Hooks): void {
  hooks = sendTo
  status = { phase: 'unavailable', current: app.getVersion(), autoCheck: getSettings().autoUpdate }
  if (!app.isPackaged || testMode()) {
    status.message = testMode() ? 'Updates are switched off in test runs.' : 'Updates work in the installed app, not in a development run.'
    return
  }
  try {
    // Start a fresh log once it has grown large.
    if (statSync(logPath()).size > MAX_LOG_BYTES) writeFileSync(logPath(), '')
  } catch {
    // No log yet.
  }
  autoUpdater.logger = { info: (m) => log('info', m), warn: (m) => log('warn', m), error: (m) => log('error', m), debug: () => {} }
  autoUpdater.autoDownload = true
  // "Later" in the restart prompt means: install when the app is closed.
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = false
  autoUpdater.allowDowngrade = false
  wireEvents()
  status = { phase: 'idle', current: status.current, autoCheck: status.autoCheck }
}

/** Checks once after a short wait, unless the user turned the check off. */
export function scheduleStartupCheck(): void {
  if (status.phase !== 'idle' || !status.autoCheck) return
  setTimeout(() => {
    if (status.autoCheck) void checkForUpdates(false)
  }, STARTUP_DELAY_MS)
}

export function getUpdateStatus(): UpdateStatus {
  return status
}

/** Looks for an update; a newer one is downloaded by the updater. Resolves once the check itself is over. */
export async function checkForUpdates(manual: boolean): Promise<UpdateStatus> {
  if (status.phase === 'unavailable' || status.phase === 'checking' || status.phase === 'downloading' || status.phase === 'ready') {
    return status
  }
  manualCheck = manual
  set('checking')
  try {
    const result = await autoUpdater.checkForUpdates()
    // A failed download rejects this promise after the 'error' event has already reported it. Nothing else awaits
    // it, so without this Electron logs an UnhandledPromiseRejectionWarning for an error that is already handled.
    result?.downloadPromise?.catch(() => {})
  } catch (error) {
    // The 'error' event usually reports it first, which leaves the 'checking' phase; only report it here if it did not.
    if (currentPhase() === 'checking') failed(error)
  }
  return status
}

export async function setAutoUpdate(on: boolean): Promise<UpdateStatus> {
  await saveSettings({ autoUpdate: on })
  status = { ...status, autoCheck: on }
  emit()
  return status
}

/** Quits the app and runs the installer for the downloaded update, which then starts the new version. */
export function installUpdate(): void {
  if (status.phase !== 'ready') return
  installRequests++
  // A test run only records the request: a real install would end the test app.
  if (testMode()) return
  hooks?.allowClose()
  // Let the IPC message finish before the app starts shutting down.
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
}

/** Test harness only: reports this status as if the updater had. */
export function testSetStatus(patch: Partial<UpdateStatus>): UpdateStatus {
  if (!testMode()) return status
  status = { ...status, ...patch }
  emit()
  return status
}

/** Test harness only: reports a failure the way the updater's 'error' event would, during the given step. */
export function testFail(stage: FailureStage, manual: boolean, text: string): UpdateStatus {
  if (!testMode()) return status
  status = { ...status, phase: stage === 'download' ? 'downloading' : 'checking' }
  manualCheck = manual
  failed(new Error(text))
  return status
}

export function testInstallRequests(): number {
  return testMode() ? installRequests : 0
}
