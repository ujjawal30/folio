import { join } from 'node:path'

// Folio runs a few short, built-in PowerShell scripts (Office conversion, text recognition, scanning).
// Each one is written to a private temporary folder and run once. Windows client editions ship with
// the execution policy set to Restricted, which refuses every .ps1 file, so the scripts are run with
// the policy lifted for that one process only (-ExecutionPolicy Bypass changes nothing on the PC).
// A policy enforced by Group Policy still wins over that flag; powershellFailure() recognises that
// case so the person sees what is wrong instead of a bare error number.

/** Windows PowerShell 5.1, the copy that ships with Windows. */
export const POWERSHELL = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

/** Arguments for running one of Folio's own scripts. `sta` is for COM user interfaces and Office. */
export function powershellArgs(script: string, args: string[], sta = false): string[] {
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...(sta ? ['-STA'] : []), '-File', script, ...args]
}

const POLICY_BLOCK = /running scripts is disabled|not digitally signed|UnauthorizedAccess|PSSecurityException|execution polic/i

export const POWERSHELL_BLOCKED =
  'Windows PowerShell won’t run scripts on this PC, and a policy set by your organization is overriding Folio. Ask your IT team to allow it, or use Folio on a PC where scripts are not blocked.'

/** Turns what PowerShell wrote to stderr into a message for the person. */
export function powershellFailure(stderr: string, fallback: string): string {
  const text = stderr.trim()
  if (POLICY_BLOCK.test(text)) return POWERSHELL_BLOCKED
  const first = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean)
  return first ? `${fallback} (${first.slice(0, 200)})` : fallback
}
