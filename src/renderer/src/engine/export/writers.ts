import { strToU8, zipSync } from 'fflate'
import type { Block, ContentImage, Paragraph, Picture, Run, Table } from './layout'

// Minimal, standards-conforming Word, Excel and PowerPoint files, written straight to zip
// archives (Office Open XML). They are plain on purpose: what matters is that the text,
// numbers, tables and pictures come through and open cleanly.

export interface PageBlocks {
  index: number
  width: number
  height: number
  blocks: Block[]
  /** A picture of the whole page (JPEG), for slides that show the page as it looks. */
  picture?: Uint8Array
}

const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g
const xml = (text: string): string =>
  text.replace(INVALID_XML, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const hex = (color: number): string => color.toString(16).padStart(6, '0').toUpperCase()
const twips = (points: number): number => Math.round(points * 20)
const emu = (points: number): number => Math.round(points * 12700)
const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

const file = (text: string): Uint8Array => strToU8(HEADER + text)
const zip = (entries: Record<string, Uint8Array>): Uint8Array => zipSync(entries, { level: 6 })

function relationships(items: { id: string; type: string; target: string }[]): string {
  return (
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    items.map((item) => `<Relationship Id="${item.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${item.type}" Target="${item.target}"/>`).join('') +
    '</Relationships>'
  )
}

// --- Plain text -------------------------------------------------------------

export function writeText(pages: PageBlocks[]): Uint8Array {
  const parts: string[] = []
  for (const page of pages) {
    const lines: string[] = []
    for (const block of page.blocks) {
      if (block.kind === 'paragraph') lines.push(block.text.trim())
      else if (block.kind === 'table') lines.push(block.rows.map((row) => row.join('\t')).join('\n'))
    }
    parts.push(lines.filter(Boolean).join('\n\n'))
  }
  return strToU8(parts.filter(Boolean).join('\n\n\f\n\n').replace(/\f/g, '') + '\n')
}

// --- Word -------------------------------------------------------------------

function wRuns(runs: Run[], forceSize?: number): string {
  return runs
    .filter((run) => run.text.length > 0)
    .map((run) => {
      const props =
        (run.family ? `<w:rFonts w:ascii="${xml(run.family)}" w:hAnsi="${xml(run.family)}" w:cs="${xml(run.family)}"/>` : '') +
        (run.bold ? '<w:b/>' : '') +
        (run.italic ? '<w:i/>' : '') +
        (run.color !== 0 ? `<w:color w:val="${hex(run.color)}"/>` : '') +
        `<w:sz w:val="${Math.max(2, Math.round((forceSize ?? run.size) * 2))}"/>`
      return `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${xml(run.text)}</w:t></w:r>`
    })
    .join('')
}

function wParagraph(paragraph: Paragraph, margin: number): string {
  const indent = paragraph.x - margin
  const props =
    (paragraph.heading ? `<w:pStyle w:val="Heading${paragraph.heading}"/>` : '') +
    `<w:spacing w:before="${twips(Math.min(paragraph.spaceBefore, 24))}" w:after="0"/>` +
    (indent > paragraph.size * 1.5 && paragraph.align === 'left' ? `<w:ind w:left="${twips(indent)}"/>` : '') +
    (paragraph.align === 'center' ? '<w:jc w:val="center"/>' : '')
  return `<w:p><w:pPr>${props}</w:pPr>${wRuns(paragraph.runs)}</w:p>`
}

function wTable(table: Table, textWidth: number): string {
  const total = table.columns.reduce((sum, column) => sum + column.width, 0) || 1
  const scale = Math.min(1, textWidth / total)
  const widths = table.columns.map((column) => twips(column.width * scale))
  const grid = widths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')
  const rows = table.rows
    .map(
      (row) =>
        '<w:tr>' +
        row
          .map((text, index) => `<w:tc><w:tcPr><w:tcW w:w="${widths[index]}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p></w:tc>`)
          .join('') +
        '</w:tr>'
    )
    .join('')
  return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl><w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`
}

function wPicture(image: ContentImage, id: number, relationship: string, textWidth: number): string {
  const scale = Math.min(1, textWidth / image.width)
  const cx = emu(image.width * scale)
  const cy = emu(image.height * scale)
  return (
    '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:drawing>' +
    `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/>` +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relationship}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  )
}

export function writeDocx(pages: PageBlocks[]): Uint8Array {
  const first = pages[0]
  // Margins follow the first page's own left edge, within reason.
  const leftmost = Math.min(
    ...pages.flatMap((page) => page.blocks.map((block) => block.x)).filter((x) => Number.isFinite(x)),
    first ? first.width / 2 : 72
  )
  const margin = Math.max(36, Math.min(108, leftmost))
  const pageWidth = first?.width ?? 612
  const pageHeight = first?.height ?? 792
  const textWidth = Math.max(72, pageWidth - 2 * margin)

  const media: Record<string, Uint8Array> = {}
  const rels: { id: string; type: string; target: string }[] = [
    { id: 'rId1', type: 'styles', target: 'styles.xml' }
  ]
  let pictureCount = 0
  const body: string[] = []
  pages.forEach((page, pageNumber) => {
    if (pageNumber > 0) body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
    for (const block of page.blocks) {
      if (block.kind === 'paragraph') body.push(wParagraph(block, margin))
      else if (block.kind === 'table') body.push(wTable(block, textWidth))
      else {
        pictureCount++
        const name = `image${pictureCount}.png`
        media[`word/media/${name}`] = (block as Picture).image.png
        const id = `rId${pictureCount + 1}`
        rels.push({ id, type: 'image', target: `media/${name}` })
        body.push(wPicture((block as Picture).image, pictureCount, id, textWidth))
      }
    }
    if (page.blocks.length === 0) body.push('<w:p/>')
  })

  const document =
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
    `<w:body>${body.join('')}<w:sectPr><w:pgSz w:w="${twips(pageWidth)}" w:h="${twips(pageHeight)}"/><w:pgMar w:top="${twips(54)}" w:right="${twips(margin)}" w:bottom="${twips(54)}" w:left="${twips(margin)}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`

  const styles =
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    [1, 2, 3]
      .map(
        (level) =>
          `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="${level - 1}"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>`
      )
      .join('') +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>' +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('') +
    '</w:tblBorders></w:tblPr></w:style></w:styles>'

  return zip({
    '[Content_Types].xml': file(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'
    ),
    '_rels/.rels': file(relationships([{ id: 'rId1', type: 'officeDocument', target: 'word/document.xml' }])),
    'word/document.xml': file(document),
    'word/styles.xml': file(styles),
    'word/_rels/document.xml.rels': file(relationships(rels)),
    ...media
  })
}

// --- Excel ------------------------------------------------------------------

const NUMBER = /^\(?[-−]?[$€£¥]?\s?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?\s?%?\)?$/

/** A cell's text as a number, if it reads as one ("1,234.50", "(12)", "45%"), as a value and whether it is a percentage. */
export function parseNumber(text: string): { value: number; percent: boolean } | null {
  const trimmed = text.trim()
  if (!NUMBER.test(trimmed)) return null
  // Identifiers such as 007 stay text.
  if (/^[-−]?0\d/.test(trimmed.replace(/[$€£¥(\s]/g, ''))) return null
  const negative = /^\(.*\)$/.test(trimmed) || /^[-−]/.test(trimmed) || /^\([-−]/.test(trimmed)
  const percent = trimmed.includes('%')
  const value = Number(trimmed.replace(/[^\d.]/g, ''))
  if (!Number.isFinite(value)) return null
  return { value: (negative ? -value : value) / (percent ? 100 : 1), percent }
}

function columnName(index: number): string {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return name
}

function sheetRows(page: PageBlocks): { cells: string[]; table: boolean }[] {
  const rows: { cells: string[]; table: boolean }[] = []
  page.blocks.forEach((block, index) => {
    if (block.kind === 'image') return
    if (index > 0 && rows.length > 0) rows.push({ cells: [], table: false })
    if (block.kind === 'paragraph') rows.push({ cells: [block.text.trim()], table: false })
    else for (const row of block.rows) rows.push({ cells: row, table: true })
  })
  return rows
}

export function writeXlsx(pages: PageBlocks[]): Uint8Array {
  const sheets = (pages.length > 0 ? pages : [{ index: 0, width: 0, height: 0, blocks: [] as Block[] }]).map((page) => {
    const rows = sheetRows(page)
    const widths: number[] = []
    const data = rows
      .map((row, r) => {
        const cells = row.cells
          .map((text, c) => {
            if (text === '') return ''
            widths[c] = Math.max(widths[c] ?? 8, Math.min(60, text.length + 2))
            const reference = `${columnName(c)}${r + 1}`
            const number = row.table ? parseNumber(text) : null
            if (number) return `<c r="${reference}"${number.percent ? ' s="1"' : ''}><v>${number.value}</v></c>`
            return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`
          })
          .join('')
        return `<row r="${r + 1}">${cells}</row>`
      })
      .join('')
    // Paragraph text lives in column A and runs across; keep it readable without widening the table.
    const columns = widths.length > 0 ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 0 && rows.some((row) => !row.table && row.cells[0]) ? Math.min(w, 40) : w}" customWidth="1"/>`).join('')}</cols>` : ''
    return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${columns}<sheetData>${data}</sheetData></worksheet>`
  })

  const entries: Record<string, Uint8Array> = {}
  sheets.forEach((sheet, index) => (entries[`xl/worksheets/sheet${index + 1}.xml`] = file(sheet)))
  entries['[Content_Types].xml'] = file(
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '</Types>'
  )
  entries['_rels/.rels'] = file(relationships([{ id: 'rId1', type: 'officeDocument', target: 'xl/workbook.xml' }]))
  entries['xl/workbook.xml'] = file(
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((_, i) => `<sheet name="${pages[i] ? `Page ${pages[i].index + 1}` : 'Sheet1'}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets></workbook>'
  )
  entries['xl/_rels/workbook.xml.rels'] = file(
    relationships([
      ...sheets.map((_, i) => ({ id: `rId${i + 1}`, type: 'worksheet', target: `worksheets/sheet${i + 1}.xml` })),
      { id: `rId${sheets.length + 1}`, type: 'styles', target: 'styles.xml' }
    ])
  )
  entries['xl/styles.xml'] = file(
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'
  )
  return zip(entries)
}

// --- PowerPoint -------------------------------------------------------------

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

const THEME = `<a:theme xmlns:a="${NS_A}" name="Folio"><a:themeElements><a:clrScheme name="Folio"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Folio"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Folio"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`

const EMPTY_TREE = `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>`

const MASTER = `<p:sldMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}">${EMPTY_TREE}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`

const LAYOUT = `<p:sldLayout xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" type="blank" preserve="1">${EMPTY_TREE}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`

function textBox(id: number, x: number, y: number, width: number, height: number, runs: Run[]): string {
  const spans = runs
    .filter((run) => run.text.length > 0)
    .map(
      (run) =>
        `<a:r><a:rPr lang="en-US" sz="${Math.max(100, Math.round(run.size * 100))}"${run.bold ? ' b="1"' : ''}${run.italic ? ' i="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${hex(run.color)}"/></a:solidFill>${run.family ? `<a:latin typeface="${xml(run.family)}"/>` : ''}</a:rPr><a:t>${xml(run.text)}</a:t></a:r>`
    )
    .join('')
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(Math.max(width, 1))}" cy="${emu(Math.max(height, 1))}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p>${spans}</a:p></p:txBody></p:sp>`
  )
}

function picture(id: number, relationship: string, x: number, y: number, width: number, height: number): string {
  return (
    `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
    `<p:blipFill><a:blip r:embed="${relationship}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr><a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(width)}" cy="${emu(height)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
  )
}

/**
 * One slide per page. 'pictures' shows each page as it looks (with its text hidden underneath, so
 * it can be searched); 'editable' lays the lines out as text boxes with the page's pictures.
 */
export function writePptx(pages: PageBlocks[], mode: 'pictures' | 'editable'): Uint8Array {
  const width = pages[0]?.width ?? 720
  const height = pages[0]?.height ?? 540
  const entries: Record<string, Uint8Array> = {}
  const slideIds: string[] = []
  const presentationRels: { id: string; type: string; target: string }[] = [{ id: 'rId1', type: 'slideMaster', target: 'slideMasters/slideMaster1.xml' }]
  let overrides = ''

  pages.forEach((page, index) => {
    const slide = index + 1
    const rels: { id: string; type: string; target: string }[] = [{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }]
    const shapes: string[] = []
    let nextId = 2
    const addMedia = (bytes: Uint8Array, extension: string): string => {
      const name = `image${slide}_${rels.length}.${extension}`
      entries[`ppt/media/${name}`] = bytes
      const id = `rId${rels.length + 1}`
      rels.push({ id, type: 'image', target: `../media/${name}` })
      return id
    }
    const scaleX = width / page.width
    const scaleY = height / page.height

    const lineBoxes = (): string[] =>
      page.blocks
        .filter((block): block is Paragraph => block.kind === 'paragraph')
        .flatMap((paragraph) => paragraph.lines)
        .map((line) => textBox(nextId++, line.x * scaleX, line.y * scaleY, line.width * scaleX, line.height * scaleY, line.runs))

    if (mode === 'pictures' && page.picture) {
      shapes.push(...lineBoxes())
      shapes.push(picture(nextId++, addMedia(page.picture, 'jpeg'), 0, 0, width, height))
    } else {
      for (const block of page.blocks) {
        if (block.kind === 'image') {
          shapes.push(picture(nextId++, addMedia(block.image.png, 'png'), block.x * scaleX, block.y * scaleY, block.width * scaleX, block.height * scaleY))
        }
      }
      shapes.push(...lineBoxes())
      // Table cells are laid out as their own text boxes at the columns they came from.
      for (const block of page.blocks) {
        if (block.kind !== 'table') continue
        const rowHeight = block.height / Math.max(1, block.rows.length)
        block.rows.forEach((row, r) =>
          row.forEach((text, c) => {
            if (!text) return
            const column = block.columns[c]
            shapes.push(
              textBox(nextId++, column.x * scaleX, (block.y + r * rowHeight) * scaleY, column.width * scaleX, rowHeight * scaleY, [
                { text, size: Math.max(6, rowHeight * 0.7), bold: false, italic: false, color: 0, family: '' }
              ])
            )
          })
        )
      }
    }
    entries[`ppt/slides/slide${slide}.xml`] = file(
      `<p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
    )
    entries[`ppt/slides/_rels/slide${slide}.xml.rels`] = file(relationships(rels))
    presentationRels.push({ id: `rId${slide + 1}`, type: 'slide', target: `slides/slide${slide}.xml` })
    slideIds.push(`<p:sldId id="${255 + slide}" r:id="rId${slide + 1}"/>`)
    overrides += `<Override PartName="/ppt/slides/slide${slide}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
  })

  presentationRels.push({ id: `rId${pages.length + 2}`, type: 'theme', target: 'theme/theme1.xml' })
  entries['[Content_Types].xml'] = file(
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
      '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
      overrides +
      '</Types>'
  )
  entries['_rels/.rels'] = file(relationships([{ id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' }]))
  entries['ppt/presentation.xml'] = file(
    `<p:presentation xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slideIds.join('')}</p:sldIdLst><p:sldSz cx="${emu(width)}" cy="${emu(height)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`
  )
  entries['ppt/_rels/presentation.xml.rels'] = file(relationships(presentationRels))
  entries['ppt/slideMasters/slideMaster1.xml'] = file(MASTER)
  entries['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = file(
    relationships([
      { id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' },
      { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' }
    ])
  )
  entries['ppt/slideLayouts/slideLayout1.xml'] = file(LAYOUT)
  entries['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = file(relationships([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]))
  entries['ppt/theme/theme1.xml'] = file(THEME)
  return zip(entries)
}
