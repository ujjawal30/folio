import { app, BrowserWindow } from 'electron'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PrintJob, PrintResult } from '@shared/ipc'

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Prints page pictures through Windows' own print dialog. Each page is an image in a hidden window, laid out
 * with a named CSS page of its own size so mixed page sizes print as they are. Scripts are off in that window.
 */
export async function printPages(job: PrintJob): Promise<PrintResult> {
  if (!Array.isArray(job.pages) || job.pages.length === 0) return { ok: false, reason: 'There is nothing to print.' }
  const folder = await mkdtemp(join(app.getPath('temp'), 'folio-print-'))
  const html = [
    '<!doctype html><html><head><meta charset="utf-8"><title>',
    escapeHtml(job.title),
    '</title><style>html,body{margin:0;padding:0;background:#fff}.page{break-after:page;overflow:hidden}.page:last-child{break-after:auto}.page img{display:block;width:100%;height:100%}',
    job.pages.map((page, index) => `@page p${index}{size:${page.widthPt}pt ${page.heightPt}pt;margin:0}.p${index}{page:p${index};width:${page.widthPt}pt;height:${page.heightPt}pt}`).join(''),
    '</style></head><body>',
    job.pages
      .map((page, index) => {
        if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(page.image)) throw new Error('Folio couldn’t prepare a page for printing. Try again.')
        return `<div class="page p${index}"><img src="${page.image}"></div>`
      })
      .join(''),
    '</body></html>'
  ].join('')
  const file = join(folder, 'print.html')
  await writeFile(file, html, 'utf8')

  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true } })
  try {
    await window.loadFile(file)
    return await new Promise<PrintResult>((resolve) => {
      window.webContents.print({ silent: false, printBackground: true }, (success, reason) => {
        // Cancelling the dialog is not a failure.
        resolve(success || reason === 'cancelled' || reason === 'Print job canceled' ? { ok: true } : { ok: false, reason })
      })
    })
  } finally {
    window.destroy()
    await rm(folder, { recursive: true, force: true })
  }
}
