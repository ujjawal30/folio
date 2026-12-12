// Makes the small PDFs the scenarios open. Real files on disk, so the app reads them the way it reads any file.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { projectRoot } from './app.mjs'

const require = createRequire(join(projectRoot, 'package.json'))
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib')

/** A document with `pages` pages, each with a coloured title bar, some grey lines and the given text lines. */
async function makePdf({ title, pages = 2, lines = [], hue = 0 }) {
  const doc = await PDFDocument.create()
  doc.setTitle(title)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  for (let p = 0; p < pages; p++) {
    const page = doc.addPage([612, 792])
    page.drawRectangle({ x: 36, y: 700, width: 540, height: 56, color: rgb(0.1 + hue * 0.2, 0.4, 0.7 - hue * 0.12) })
    page.drawText(`${title} (page ${p + 1})`, { x: 50, y: 720, size: 20, font: bold, color: rgb(1, 1, 1) })
    lines.forEach((text, i) => page.drawText(text, { x: 50, y: 660 - i * 24, size: 14, font: regular }))
    for (let l = 0; l < 8; l++) page.drawRectangle({ x: 50, y: 520 - l * 30, width: 500 - (l % 3) * 90, height: 7, color: rgb(0.82, 0.82, 0.85) })
  }
  return doc.save()
}

/**
 * Writes the test files into `dir` and returns their paths:
 * report (3 pages), invoice (2), notes (1), secret (1 page with a recognisable account number to redact),
 * form (1 page with a text field and a check box).
 */
export async function makeTestPdfs(dir) {
  mkdirSync(dir, { recursive: true })
  const specs = {
    report: { title: 'Quarterly report', pages: 3, hue: 0 },
    invoice: { title: 'Invoice 2041', pages: 2, hue: 1 },
    notes: { title: 'Meeting notes', pages: 1, hue: 2 },
    secret: { title: 'Account letter', pages: 1, hue: 3, lines: ['Dear customer,', 'Your account number is SECRET-4417.', 'Keep it safe.'] }
  }
  const paths = {}
  for (const [key, spec] of Object.entries(specs)) {
    paths[key] = join(dir, `${key}.pdf`)
    writeFileSync(paths[key], await makePdf(spec))
  }
  // A fillable form: one text field and one check box.
  const form = await PDFDocument.create()
  const page = form.addPage([612, 792])
  const helvetica = await form.embedFont(StandardFonts.Helvetica)
  page.drawText('Application form', { x: 50, y: 720, size: 20, font: helvetica })
  const name = form.getForm().createTextField('applicant.name')
  name.addToPage(page, { x: 50, y: 660, width: 240, height: 24 })
  const agree = form.getForm().createCheckBox('applicant.agree')
  agree.addToPage(page, { x: 50, y: 620, width: 18, height: 18 })
  paths.form = join(dir, 'form.pdf')
  writeFileSync(paths.form, await form.save())
  return paths
}
