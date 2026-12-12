// A picture of the right panel in each of its states, to review the panels side by side (phase 5 of EDIT_PANEL_PLAN.md).
// Only runs when PANEL_SHOTS names a folder to write into:  PANEL_SHOTS=C:/some/folder node test/ui/run.mjs --only panel-shots
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.env.PANEL_SHOTS ?? ''

const STATES = [
  ['header-footer', { leftPanel: 'edit', openForm: 'header-footer' }],
  ['watermark', { leftPanel: 'edit', openForm: 'watermark' }],
  ['background', { leftPanel: 'edit', openForm: 'background' }],
  ['link', { leftPanel: 'edit', openForm: 'link' }],
  ['button', { leftPanel: 'edit', openForm: 'button' }],
  ['attach', { leftPanel: 'edit', openForm: 'attach' }],
  ['bates', { leftPanel: 'stamp', openForm: 'bates' }],
  ['stamp', { leftPanel: 'stamp', openForm: 'stamp' }],
  ['compress', { leftPanel: 'compress', openForm: 'compress' }],
  ['protect', { leftPanel: 'protect', openForm: 'protect' }],
  ['sanitize', { leftPanel: 'protect', openForm: 'sanitize' }],
  ['redact-find', { leftPanel: 'redact', openForm: 'redact-find', mode: 'redact' }],
  ['redact-marks', { leftPanel: 'redact', openForm: null, mode: 'redact' }],
  ['convert', { leftPanel: 'convert', openForm: null }],
  ['esign', { leftPanel: 'esign', openForm: null }],
  ['organize', { leftPanel: 'organize', openForm: null, organize: true }],
  ['prepare-form', { leftPanel: 'prepare-form', openForm: null, mode: 'form' }],
  ['measure', { leftPanel: 'measure', openForm: null, mode: 'measure' }],
  ['tool-properties', { leftPanel: null, openForm: null, tool: 'highlight', inspectorOpen: true }],
  ['document', { leftPanel: null, openForm: null, tool: 'select', inspectorOpen: true }]
]

export default {
  name: 'Panel pictures (only when PANEL_SHOTS is set)',
  async run({ app, check, pdfs, work, openDoc }) {
    if (!OUT) {
      check('panel pictures are taken only on request (set PANEL_SHOTS)', true)
      return
    }
    const target = join(work, 'audit.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    for (const [name, patch] of STATES) {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', organize: false, workbench: 'edit' }), { tab })
      await app.sleep(300)
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, a.patch), { tab, patch })
      await app.sleep(700)
      const rect = await app.run(() => {
        const e = document.querySelector('[data-frame="inspector"]')
        if (!e) return null
        const r = e.getBoundingClientRect()
        return { x: r.left, y: r.top, width: r.width, height: r.height }
      })
      if (rect) await app.screenshot(`${OUT}/${name}.png`, rect)
      else console.log('no dock for', name)
    }
    check(`pictures of ${STATES.length} panel states written to ${OUT}`, true)
  }
}
