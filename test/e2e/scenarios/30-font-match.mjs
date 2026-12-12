// How a font name in a PDF is matched to a family for editing (explainMatch), against the fonts really installed on this machine.
export default {
  name: 'Font matching report',
  async run({ app, check }) {
    await app.run(() => window.__studio.textFonts.useFonts.getState().load())
    await app.waitFor(() => window.__studio.textFonts.useFonts.getState().state === 'ready')
    const report = await app.run(() => {
      const { explainMatch, useFonts } = window.__studio.textFonts
      const system = useFonts.getState().system
      const names = ['ABCDEF+Arial-BoldMT', 'ArialMT', 'TimesNewRomanPSMT', 'SegoeUI-Semibold', 'Calibri-Bold', 'Consolas', 'Helvetica', 'Courier', 'ZzzNotInstalled-Regular', 'ZzzSerifFace-Regular']
      return { count: system.size, rows: names.map((name) => ({ name, ...explainMatch(name, system) })) }
    })
    const by = Object.fromEntries(report.rows.map((row) => [row.name, row]))
    console.log(`  installed families: ${report.count}`)
    for (const row of report.rows) console.log(`  ${row.name.padEnd(26)} -> ${row.family.padEnd(26)} via ${row.via} (compared as "${row.wanted}")`)
    check('fonts are listed', report.count > 20, String(report.count))
    check('Arial-BoldMT with a subset prefix matches the installed Arial', by['ABCDEF+Arial-BoldMT'].family === 'sys:Arial' && ['postscript', 'exact'].includes(by['ABCDEF+Arial-BoldMT'].via), JSON.stringify(by['ABCDEF+Arial-BoldMT']))
    check('TimesNewRomanPSMT matches Times New Roman by its PostScript name', by['TimesNewRomanPSMT'].family === 'sys:Times New Roman' && by['TimesNewRomanPSMT'].via === 'postscript', JSON.stringify(by['TimesNewRomanPSMT']))
    check('Calibri-Bold matches Calibri by PostScript name', by['Calibri-Bold'].family === 'sys:Calibri' && by['Calibri-Bold'].via === 'postscript', JSON.stringify(by['Calibri-Bold']))
    check('the standard Courier stays the standard Courier, not Courier New', by['Courier'].family === 'std:Courier' && by['Courier'].via === 'standard', JSON.stringify(by['Courier']))
    check('SegoeUI-Semibold matches the installed Segoe UI Semibold face (or Segoe UI)', ['sys:Segoe UI Semibold', 'sys:Segoe UI'].includes(by['SegoeUI-Semibold'].family), JSON.stringify(by['SegoeUI-Semibold']))
    check('Helvetica is the standard Helvetica', by['Helvetica'].family === 'std:Helvetica' && by['Helvetica'].via === 'standard', JSON.stringify(by['Helvetica']))
    check('an unknown font is reported as the default, a serif-sounding one as a class guess', by['ZzzNotInstalled-Regular'].via === 'default' && by['ZzzSerifFace-Regular'].family === 'std:Times' && by['ZzzSerifFace-Regular'].via === 'class', JSON.stringify([by['ZzzNotInstalled-Regular'], by['ZzzSerifFace-Regular']]))
  }
}
