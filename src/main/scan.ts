import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ScanResult } from '@shared/ipc'
import { POWERSHELL, powershellArgs, powershellFailure } from './powershell'

// Scanning goes through Windows Image Acquisition (WIA): the system's own scan dialog lets the
// user pick the scanner, resolution and colour mode, and hands back one image. As with text
// recognition, a short built-in PowerShell script makes the call and the image travels through
// a private temporary folder.

const SCRIPT = String.raw`param([string]$Out)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
function Emit($object) { [Console]::Out.WriteLine(($object | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
try {
  $dialog = New-Object -ComObject WIA.CommonDialog
  # Scanner device, unspecified intent, maximise quality, PNG, show the standard scan dialog.
  $image = $dialog.ShowAcquireImage(1, 0, 131072, '{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}', $false, $true, $false)
  if ($null -eq $image) { Emit @{ cancelled = $true }; exit 0 }
  $image.SaveFile($Out)
  Emit @{ ok = $true }
} catch {
  Emit @{ error = $_.Exception.Message; code = ('{0:X8}' -f $_.Exception.HResult) }
  exit 1
}
`


// WIA error codes that mean there is no usable scanner.
const NO_DEVICE = new Set(['80210015', '80210005', '80210001'])

/** Asks the user to scan one page with the Windows scan dialog. */
export async function scanOnePage(): Promise<ScanResult> {
  const dir = await mkdtemp(join(tmpdir(), 'folio-scan-'))
  try {
    const script = join(dir, 'scan.ps1')
    const out = join(dir, 'page.png')
    await writeFile(script, '\uFEFF' + SCRIPT, 'utf8')
    let stderr = ''
    const output = await new Promise<string>((resolve, reject) => {
      // The scan dialog is a COM user interface, which needs a single-threaded apartment (-STA).
      const child = spawn(POWERSHELL, powershellArgs(script, ['-Out', out], true), {
        windowsHide: false,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      let stdout = ''
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => (stdout += chunk))
      child.stderr.on('data', (chunk: string) => (stderr += chunk))
      child.on('error', (error) => reject(new Error(`Folio couldn’t start Windows PowerShell (${error.message}). Check that it’s available and not blocked by your organization.`)))
      child.on('close', () => resolve(stdout))
    })
    const line = output
      .split('\n')
      .map((text) => text.trim())
      .filter(Boolean)
      .pop()
    let result: { ok?: boolean; cancelled?: boolean; error?: string; code?: string } = {}
    try {
      result = line ? (JSON.parse(line) as typeof result) : {}
    } catch {
      // Falls through to the generic error below.
    }
    if (result.cancelled) return { cancelled: true }
    if (result.ok) {
      const data = await readFile(out)
      return { data: new Uint8Array(data) }
    }
    if (result.code && NO_DEVICE.has(result.code.toUpperCase())) {
      return { error: 'No scanner was found. Connect a scanner, turn it on and try again.' }
    }
    return { error: result.error || powershellFailure(stderr, 'The scanner didn’t return a scan. Check that it’s on and connected, then try again.') }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
