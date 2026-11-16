import { app, shell } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)

const APP_NAME = 'Folio'
// Must match the ProgId electron-builder auto-generates: appId.ext (dots kept).
const PROG_ID = 'com.folio.app.pdf'
const CAP_KEY = 'Software\\Folio\\Capabilities'

function reg(...args: string[]): Promise<{ stdout: string }> {
  return execFileP('reg', args, { timeout: 5_000 }).catch(() => ({ stdout: '' }))
}

async function registerAllEntries(): Promise<void> {
  const exePath = process.execPath

  const docIconCandidates = app.isPackaged
    ? [
        join(process.resourcesPath, 'pdf-doc.ico'),
        join(process.resourcesPath, 'assets', 'pdf-doc.ico')
      ]
    : [
        join(app.getAppPath(), 'assets', 'pdf-doc.ico')
      ]
  const docIconPath = docIconCandidates.find((candidate) => existsSync(candidate))
  const defaultIcon = docIconPath ? `"${docIconPath}"` : `"${exePath}",0`

  // ProgId → open command and icon (PdfDoc.ico for PDF document files).
  const progBase = `HKCU\\Software\\Classes\\${PROG_ID}`
  await reg('add', progBase, '/ve', '/d', 'PDF Document', '/f')
  await reg('add', `${progBase}\\DefaultIcon`, '/ve', '/d', defaultIcon, '/f')
  await reg('add', `${progBase}\\shell\\open\\command`, '/ve', '/d', `"${exePath}" "%1"`, '/f')

  // .pdf → add our ProgId to the "Open with" candidates list.
  await reg('add', 'HKCU\\Software\\Classes\\.pdf\\OpenWithProgIds', '/v', PROG_ID, '/d', '', '/f')

  // Applications\{exe} → exe-based "Open with" entry (the separate row Windows
  // shows for apps that are not yet the default).
  const exeName = 'Folio.exe'
  const appBase = `HKCU\\Software\\Classes\\Applications\\${exeName}`
  await reg('add', `${appBase}\\SupportedTypes`, '/v', '.pdf', '/d', '', '/f')
  await reg('add', `${appBase}\\shell\\open\\command`, '/ve', '/d', `"${exePath}" "%1"`, '/f')

  // Capabilities → required for Windows Settings → Default apps.
  await reg('add', 'HKCU\\Software\\RegisteredApplications', '/v', APP_NAME, '/d', CAP_KEY, '/f')
  await reg('add', `HKCU\\${CAP_KEY}`, '/v', 'ApplicationName', '/d', APP_NAME, '/f')
  await reg('add', `HKCU\\${CAP_KEY}`, '/v', 'ApplicationIcon', '/d', `"${exePath}",0`, '/f')
  await reg('add', `HKCU\\${CAP_KEY}`, '/v', 'ApplicationDescription', '/d', 'View, edit, fill, sign and redact PDF documents', '/f')
  await reg('add', `HKCU\\${CAP_KEY}\\FileAssociations`, '/v', '.pdf', '/d', PROG_ID, '/f')
  await reg('add', `HKCU\\${CAP_KEY}\\MimeAssociations`, '/v', 'application/pdf', '/d', PROG_ID, '/f')
}

/**
 * Writes Windows registry entries so the app appears in "Open with" for .pdf
 * and in Windows Settings → Default apps. Only runs when the app is packaged
 * (the installed build has the NSIS installer do this; the win-unpacked build
 * has no installer, so the app self-registers on first run).
 *
 * Does a cheap check first so it is a no-op after the first run.
 */
export async function ensureOpenWithRegistered(): Promise<void> {
  if (!app.isPackaged) return
  const { stdout } = await reg('query', `HKCU\\${CAP_KEY}`, '/v', 'ApplicationName')
  if (stdout.includes('Folio')) return
  await registerAllEntries()
}

/**
 * Returns true when this app is the current user's chosen default for .pdf.
 * Reads the UserChoice key that Windows 8+ uses for per-user defaults.
 */
export async function isDefaultPdfViewer(): Promise<boolean> {
  const { stdout } = await reg(
    'query',
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf\\UserChoice',
    '/v', 'ProgId'
  )
  return stdout.includes(PROG_ID)
}

/**
 * Opens Windows Settings at Default apps so the user can pick Folio.
 * Windows 8+ blocks setting file defaults programmatically (hash protection),
 * so directing the user to the Settings page is the only supported path.
 */
export function openDefaultAppsSettings(): Promise<void> {
  return shell.openExternal('ms-settings:defaultapps')
}
