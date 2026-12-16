/**
 * Tells a file dragged in from outside the window (Explorer, the desktop) from a drag that started inside it.
 *
 * Chromium adds a `Files` entry to the data of any dragged `<img>` (the app logo, a thumbnail, a stamp), so `types`
 * alone cannot be trusted. Two guards: a `dragstart` in this window marks the drag as internal until it ends, and an
 * external file drag carries nothing but `Files` (an image dragged from a web page also brings a URL or HTML).
 */

let internalDrag = false

if (typeof window !== 'undefined') {
  window.addEventListener('dragstart', () => (internalDrag = true), true)
  // `dragend` fires on the source even when the drop lands elsewhere; `drop` covers a source that was removed.
  window.addEventListener('dragend', () => (internalDrag = false), true)
  window.addEventListener('drop', () => (internalDrag = false), true)
}

const OTHER_PAYLOADS = ['text/uri-list', 'text/html', 'text/plain', 'text/x-moz-url', 'DownloadURL']

/** True when this drag carries files from outside the app. */
export function isExternalFileDrag(data: DataTransfer | null | undefined): boolean {
  if (internalDrag || !data) return false
  const types = Array.from(data.types)
  return types.includes('Files') && !OTHER_PAYLOADS.some((type) => types.includes(type))
}
