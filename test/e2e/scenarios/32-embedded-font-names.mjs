// Some PDF writers name every font "F1", "F2" in the file's font dictionaries; the real name is in the embedded font program.
// A PDF is built here whose fonts are called F1 and F2 but are Georgia and Georgia Bold, and the editor must see Georgia.
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { projectRoot } from '../lib/app.mjs'

const require = createRequire(join(projectRoot, 'package.json'))
const { PDFDocument, PDFName } = require('pdf-lib')

async function build(path) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 792])
  const widths = Array.from({ length: 95 }, () => 500)
  const font = (name, file) => {
    const bytes = readFileSync(file)
    const program = doc.context.flateStream(bytes, { Length1: bytes.length })
    const descriptor = doc.context.obj({
      Type: 'FontDescriptor',
      FontName: name,
      Flags: 32,
      FontBBox: [0, -200, 1000, 900],
      ItalicAngle: 0,
      Ascent: 900,
      Descent: -200,
      CapHeight: 700,
      StemV: 80,
      FontFile2: doc.context.register(program)
    })
    return doc.context.register(
      doc.context.obj({ Type: 'Font', Subtype: 'TrueType', BaseFont: name, FirstChar: 32, LastChar: 126, Widths: widths, Encoding: 'WinAnsiEncoding', FontDescriptor: doc.context.register(descriptor) })
    )
  }
  const resources = doc.context.obj({ Font: { F1: font('F1', 'C:/Windows/Fonts/georgia.ttf'), F2: font('F2', 'C:/Windows/Fonts/georgiab.ttf') } })
  page.node.set(PDFName.of('Resources'), resources)
  const content = doc.context.stream('BT /F1 20 Tf 72 700 Td (Regular line in the first font) Tj ET\nBT /F2 20 Tf 72 650 Td (Bold line in the second font) Tj ET\n')
  page.node.set(PDFName.of('Contents'), doc.context.register(content))
  writeFileSync(path, await doc.save())
}

export default {
  name: 'Fonts named F1 and F2 in the file are recognised from the embedded font',
  async run({ app, check, work, openDoc }) {
    const pdf = join(work, 'anonymous-fonts.pdf')
    await build(pdf)
    const tab = await openDoc(pdf)
    await app.run(() => window.__studio.textFonts.fontsReady())
    const rows = await app.run(async (a) => {
      const id = window.__studio.workspace.getState().documents[a.tab].engineId
      const { explainMatch, useFonts } = window.__studio.textFonts
      const blocks = await window.__studio.engine.getTextBlocks(id, 0)
      return blocks.map((b) => ({ text: b.text, fontName: b.fontName, bold: b.bold, italic: b.italic, size: b.size, match: explainMatch(b.fontName, useFonts.getState().system) }))
    }, { tab })
    check('both lines are read', rows.length === 2, JSON.stringify(rows))
    const [regular, bold] = rows
    check('the first font is Georgia, regular, matched by its PostScript name', regular?.fontName === 'Georgia' && !regular.bold && regular.match.family === 'sys:Georgia' && regular.match.via === 'postscript', JSON.stringify(regular))
    check('the second is Georgia Bold, bold', bold?.fontName === 'Georgia-Bold' && bold.bold && bold.match.family === 'sys:Georgia', JSON.stringify(bold))
    check('sizes are the ones set', Math.abs(regular.size - 20) < 0.2, JSON.stringify(regular))
  }
}
