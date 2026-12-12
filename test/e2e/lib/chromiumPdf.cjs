// Prints a small page with Chromium (as a browser's Print to PDF does): Segoe UI text, drawn under a 0.75 scale. Run with Electron:
//   electron chromiumPdf.cjs <output.pdf>
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const [, , out] = process.argv
const html = `<!doctype html><meta charset="utf-8"><body style="font-family:'Segoe UI';margin:40px"><h1 style="font-size:36px;font-weight:700">Certified to Serve | HC Forward</h1><p style="font-size:14px;width:600px">Read each scenario carefully and choose the single best answer, as if you were a practitioner on the account. Most questions describe a real situation on a client account.</p><p style="font-family:Inter,Roboto,'Open Sans',sans-serif;font-size:14px">Fallback stack paragraph that is not installed.</p></body>`
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false })
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  fs.writeFileSync(out, await w.webContents.printToPDF({ pageSize: 'Letter' }))
  app.quit()
})
