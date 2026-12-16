import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserWindow } from 'electron'
import type { ConvertOptions, ConvertResult, Converters, SourceKind } from '@shared/ipc'
import { POWERSHELL, powershellArgs, powershellFailure } from './powershell'

// Turning other kinds of file into PDF.
//  - Text and HTML are printed by a hidden Chromium window with scripts and network switched off.
//  - Word, Excel and PowerPoint files are opened read-only by those programs (through COM,
//    from a short built-in Windows PowerShell script) with macros disabled, and saved as PDF.
//    LibreOffice is used instead when it is installed and the Office program is not.

const TEXT = new Set(['.txt', '.md', '.log'])
const HTML = new Set(['.html', '.htm'])
const WORD = new Set(['.doc', '.docx', '.docm', '.rtf', '.odt'])
const EXCEL = new Set(['.xls', '.xlsx', '.xlsm', '.csv', '.ods'])
const POWERPOINT = new Set(['.ppt', '.pptx', '.pptm', '.pps', '.ppsx', '.odp'])
export const IMAGES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'])

export function sourceKind(path: string): SourceKind | null {
  const extension = extname(path).toLowerCase()
  if (IMAGES.has(extension)) return 'image'
  if (TEXT.has(extension)) return 'text'
  if (HTML.has(extension)) return 'html'
  if (WORD.has(extension)) return 'word'
  if (EXCEL.has(extension)) return 'excel'
  if (POWERPOINT.has(extension)) return 'powerpoint'
  return null
}

export const SUPPORTED_EXTENSIONS = [...IMAGES, ...TEXT, ...HTML, ...WORD, ...EXCEL, ...POWERPOINT].map((e) => e.slice(1))

const TIMEOUT_MS = 3 * 60 * 1000

const SCRIPT = String.raw`param([string]$Kind, [string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
function Emit($object) { [Console]::Out.WriteLine(($object | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
$app = $null
$doc = $null
$docs = $null
function Release($object) { if ($object) { try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($object) } catch { } } }
try {
  if ($Kind -eq 'word' -or $Kind -eq 'pdf2docx') {
    $app = New-Object -ComObject Word.Application
    # Word asks the person to confirm before it turns a PDF into a Word document, and nothing but a
    # click can answer it, so for that one job Word is shown. Other conversions run hidden.
    $app.Visible = ($Kind -eq 'pdf2docx')
    $app.DisplayAlerts = 0
    # Never run macros in a file we did not write.
    $app.AutomationSecurity = 3
    # Open read-only, not added to the recent list.
    $docs = $app.Documents
    $doc = $docs.Open($In, $false, $true, $false)
    if ($Kind -eq 'word') { $doc.ExportAsFixedFormat($Out, 17) } else { $doc.SaveAs2($Out, 16) }
    $doc.Close($false)
  } elseif ($Kind -eq 'excel') {
    $app = New-Object -ComObject Excel.Application
    $app.Visible = $false
    $app.DisplayAlerts = $false
    $app.AutomationSecurity = 3
    # Do not update links to other files; open read-only.
    $docs = $app.Workbooks
    $doc = $docs.Open($In, 0, $true)
    $doc.ExportAsFixedFormat(0, $Out)
    $doc.Close($false)
  } elseif ($Kind -eq 'powerpoint') {
    $app = New-Object -ComObject PowerPoint.Application
    $app.AutomationSecurity = 3
    # Read-only, untitled, without a window.
    $docs = $app.Presentations
    $doc = $docs.Open($In, -1, 0, 0)
    $doc.SaveAs($Out, 32)
    $doc.Close()
  } else {
    throw "Unknown kind $Kind"
  }
  Emit @{ ok = $true }
} catch {
  Emit @{ error = $_.Exception.Message }
  exit 1
} finally {
  # Let go of every COM wrapper before quitting; one left behind keeps the process waiting to exit.
  Release $doc
  Release $docs
  if ($app) { try { $app.Quit() } catch { } ; Release $app }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`

let running: ChildProcess | null = null

export function cancelConvert(): void {
  running?.kill()
}

/** Which converters this PC has. */
export async function detectConverters(): Promise<Converters> {
  const registered = (name: string): Promise<boolean> =>
    new Promise((resolve) => {
      execFile('reg.exe', ['query', `HKCR\\${name}\\CLSID`], { windowsHide: true }, (error) => resolve(!error))
    })
  const [word, excel, powerpoint] = await Promise.all([
    registered('Word.Application'),
    registered('Excel.Application'),
    registered('PowerPoint.Application')
  ])
  return { word, excel, powerpoint, libreoffice: findLibreOffice() !== null }
}

function findLibreOffice(): string | null {
  const candidates = [
    join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'LibreOffice', 'program', 'soffice.exe'),
    join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'LibreOffice', 'program', 'soffice.exe')
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

/** Runs one of the Office conversions. Rejects with the program's own message when it fails. */
async function runOffice(kind: 'word' | 'excel' | 'powerpoint' | 'pdf2docx', input: string, output: string, dir: string): Promise<void> {
  const script = join(dir, 'office.ps1')
  await writeFile(script, '\uFEFF' + SCRIPT, 'utf8')
  await new Promise<void>((resolve, reject) => {
    // COM automation of Office wants a single-threaded apartment (-STA).
    const child = spawn(POWERSHELL, powershellArgs(script, ['-Kind', kind, '-In', input, '-Out', output], true), {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    running = child
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => (stderr += chunk))
    child.stdout.on('data', (chunk: string) => (stdout += chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(new Error(`Folio couldn’t start Windows PowerShell (${error.message}). Check that it’s available and not blocked by your organization.`))
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (running === child) running = null
      const last = stdout.split('\n').map((line) => line.trim()).filter(Boolean).pop()
      let result: { ok?: boolean; error?: string } = {}
      try {
        result = last ? (JSON.parse(last) as typeof result) : {}
      } catch {
        // Handled below.
      }
      if (result.ok && code === 0) resolve()
      else if (signal) reject(Object.assign(new Error('The conversion was canceled or took too long. Try again, or try a smaller file.'), { stopped: true }))
      else reject(new Error(result.error?.trim() || powershellFailure(stderr, `Folio couldn’t convert the file (error ${code}). Try again, or open it in its own app and save it as a PDF.`)))
    })
  })
}

async function runLibreOffice(exe: string, input: string, dir: string): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(exe, ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', dir, input], {
      windowsHide: true,
      stdio: 'ignore'
    })
    running = child
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS)
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(new Error(`Folio couldn’t start LibreOffice (${error.message}). Try again, or reinstall LibreOffice.`))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (running === child) running = null
      if (code === 0) resolve()
      else reject(new Error(`LibreOffice couldn’t convert the file (error ${code}). Try again, or open it in its own app and save it as a PDF.`))
    })
  })
  return join(dir, `${basename(input, extname(input))}.pdf`)
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Prints a page of HTML to PDF in a hidden window that cannot run scripts or reach the network. */
async function printHtml(fileUrl: string, options: ConvertOptions): Promise<Uint8Array> {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      webSecurity: true,
      partition: `convert-${Date.now()}`
    }
  })
  const margin = Math.min(0.75, (Math.min(options.pageSize.width, options.pageSize.height) / 72) * 0.1)
  try {
    window.webContents.session.webRequest.onBeforeRequest((details, callback) => {
      // Only local content: remote images, styles and fonts are not fetched.
      callback({ cancel: !/^(file|data|blob):/i.test(details.url) })
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    await window.loadURL(fileUrl)
    return new Uint8Array(
      await window.webContents.printToPDF({
        // Electron 45 reads a size object in inches (its docs say microns, which makes printing fail). Margins are inches too.
        pageSize: { width: options.pageSize.width / 72, height: options.pageSize.height / 72 },
        printBackground: true,
        margins: { top: margin, bottom: margin, left: margin, right: margin }
      })
    )
  } finally {
    window.destroy()
  }
}

function textPage(text: string, title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
body { margin: 0; font: 10pt/1.35 Consolas, 'Courier New', monospace; }
pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
</style></head><body><pre>${escapeHtml(text)}</pre></body></html>`
}

/** Converts one source file to PDF bytes. */
export async function convertToPdf(path: string, kind: SourceKind, options: ConvertOptions): Promise<ConvertResult> {
  const dir = await mkdtemp(join(tmpdir(), 'folio-convert-'))
  try {
    if (kind === 'text') {
      const page = join(dir, 'text.html')
      await writeFile(page, textPage((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''), basename(path)), 'utf8')
      return { data: await printHtml(pathToFileURL(page).href, options) }
    }
    if (kind === 'html') return { data: await printHtml(pathToFileURL(path).href, options) }
    if (kind === 'image') return { error: 'Images can’t be converted this way. Use “Add image files” instead.' }

    const converters = await detectConverters()
    const output = join(dir, 'out.pdf')
    const libre = findLibreOffice()
    if (converters[kind]) {
      try {
        await runOffice(kind, path, output, dir)
        return { data: new Uint8Array(await readFile(output)) }
      } catch (error) {
        // Office is registered but would not run (blocked script, broken or unactivated install):
        // use LibreOffice if it is here, unless the person cancelled.
        if (!libre || (error as { stopped?: boolean }).stopped) throw error
      }
    }
    if (libre) return { data: new Uint8Array(await readFile(await runLibreOffice(libre, path, dir))) }
    const program = kind === 'word' ? 'Microsoft Word' : kind === 'excel' ? 'Microsoft Excel' : 'Microsoft PowerPoint'
    return { error: `Converting this file needs ${program} or LibreOffice, and neither is installed. Install one of them, then try again.` }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Uses Microsoft Word to turn PDF bytes into a Word document. */
export async function pdfToWord(pdf: Uint8Array): Promise<ConvertResult> {
  const dir = await mkdtemp(join(tmpdir(), 'folio-convert-'))
  try {
    const input = join(dir, 'in.pdf')
    const output = join(dir, 'out.docx')
    await writeFile(input, pdf)
    await runOffice('pdf2docx', input, output, dir)
    return { data: new Uint8Array(await readFile(output)) }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
