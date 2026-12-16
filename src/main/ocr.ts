import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OcrPage, OcrResult } from '@shared/ipc'
import { POWERSHELL, powershellArgs, powershellFailure } from './powershell'

// Text recognition uses the OCR engine that ships with Windows (Windows.Media.Ocr). Electron
// cannot call WinRT directly, so a short PowerShell script does it: the pages are written as
// PNG files into a private temporary folder, the script prints one line of JSON per page, and
// the folder is deleted afterwards. The script is part of the app (not read from anywhere else)
// and is run with the execution policy lifted for that process (see powershell.ts), because
// Windows PCs ship with it set to Restricted, which refuses every script file.

const SCRIPT = String.raw`param([string]$Dir, [string]$Language, [switch]$List)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
function Emit($object) { [Console]::Out.WriteLine(($object | ConvertTo-Json -Compress -Depth 6)); [Console]::Out.Flush() }
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
  if ($List) {
    $tags = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag })
    Emit @{ languages = [object[]]$tags }
    exit 0
  }
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq ('IAsyncOperation' + [char]96 + '1')
  })[0]
  function Await($operation, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    $null = $task.Wait(-1)
    $task.Result
  }
  if ($Language) {
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language $Language))
  } else {
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  }
  if (-not $engine) { Emit @{ error = 'no-engine' }; exit 2 }
  foreach ($file in (Get-ChildItem -LiteralPath $Dir -Filter *.png | Sort-Object Name)) {
    $storage = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($file.FullName)) ([Windows.Storage.StorageFile])
    $stream = Await ($storage.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $words = New-Object System.Collections.ArrayList
    foreach ($line in $result.Lines) {
      foreach ($word in $line.Words) {
        $rect = $word.BoundingRect
        $null = $words.Add(@{ t = $word.Text; x = [math]::Round($rect.X, 1); y = [math]::Round($rect.Y, 1); w = [math]::Round($rect.Width, 1); h = [math]::Round($rect.Height, 1) })
      }
    }
    Emit @{ name = $file.Name; width = $bitmap.PixelWidth; height = $bitmap.PixelHeight; words = [object[]]$words.ToArray() }
    $stream.Dispose()
  }
} catch {
  Emit @{ error = $_.Exception.Message }
  exit 1
}
`

const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/

let running: ChildProcess | null = null

/** Starts the OCR script and collects one parsed JSON object per output line. */
async function runScript(args: string[], dir: string, onLine: (value: Record<string, unknown>) => void): Promise<void> {
  const script = join(dir, 'ocr.ps1')
  // A byte order mark makes Windows PowerShell read the file as UTF-8.
  await writeFile(script, '\uFEFF' + SCRIPT, 'utf8')
  await new Promise<void>((resolve, reject) => {
    const child = spawn(POWERSHELL, powershellArgs(script, args), {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    running = child
    let buffer = ''
    let stderr = ''
    let failure: string | null = null
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        if (line) {
          try {
            const value = JSON.parse(line) as Record<string, unknown>
            if (typeof value.error === 'string') failure = value.error
            else onLine(value)
          } catch {
            // Not JSON (a stray warning): ignore it.
          }
        }
        newline = buffer.indexOf('\n')
      }
    })
    child.stderr.on('data', (chunk: string) => (stderr += chunk))
    child.on('error', (error) => reject(new Error(`Folio couldn’t start Windows PowerShell (${error.message}). Check that it’s available and not blocked by your organization.`)))
    child.on('close', (code, signal) => {
      if (running === child) running = null
      if (signal) reject(new Error('cancelled'))
      else if (failure) reject(new Error(failure))
      else if (code !== 0) reject(new Error(powershellFailure(stderr, `Text recognition stopped unexpectedly (error ${code}). Try again.`)))
      else resolve()
    })
  })
}

export function cancelOcr(): void {
  running?.kill()
}

/** The languages Windows can recognise text in. */
export async function ocrLanguages(): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'folio-ocr-'))
  try {
    const found: string[] = []
    await runScript(['-Dir', dir, '-List'], dir, (value) => {
      if (Array.isArray(value.languages)) found.push(...(value.languages as string[]))
    })
    return found
  } catch (error) {
    console.warn('Could not list text recognition languages:', error instanceof Error ? error.message : error)
    return []
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Recognises the text on each PNG image, in order. */
export async function runOcr(
  pages: Uint8Array[],
  language: string,
  onProgress: (done: number, total: number) => void
): Promise<OcrResult> {
  if (language && !LANGUAGE_TAG.test(language)) throw new Error('Folio doesn’t recognize that language. Choose another one.')
  if (running) throw new Error('Text recognition is already running. Wait for it to finish, then try again.')
  const dir = await mkdtemp(join(tmpdir(), 'folio-ocr-'))
  try {
    const digits = String(pages.length).length
    await Promise.all(pages.map((data, index) => writeFile(join(dir, `${String(index).padStart(digits, '0')}.png`), data)))
    const results: OcrPage[] = []
    await runScript(['-Dir', dir, ...(language ? ['-Language', language] : [])], dir, (value) => {
      results.push({
        width: Number(value.width),
        height: Number(value.height),
        words: (Array.isArray(value.words) ? value.words : []).map((word: { t: string; x: number; y: number; w: number; h: number }) => ({
          text: String(word.t),
          x: Number(word.x),
          y: Number(word.y),
          width: Number(word.w),
          height: Number(word.h)
        }))
      })
      onProgress(results.length, pages.length)
    })
    if (results.length !== pages.length) throw new Error('Text recognition didn’t finish every page. Try again.')
    return { pages: results }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
