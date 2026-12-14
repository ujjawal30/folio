// One properties component: an armed tool's properties are drawn in the Inspector only. There is no options row under the toolbar.
// Arming a tool that has properties brings the Inspector up on that tool; the Redact and Measure panels carry the same component.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

export default {
  name: 'Properties: the Inspector follows the armed tool',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'props.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'
    const view = () => app.run((id) => { const v = window.__studio.workspace.getState().views[id]; return { tool: v.tool, mode: v.mode, left: v.leftPanel, inspector: v.inspectorOpen, wb: v.workbench, pin: v.pinTool } }, tab)
    const exists = (selector) => app.run((s) => !!document.querySelector(s), selector)
    const reset = async () => {
      await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: null, inspectorOpen: false, tool: 'select', mode: 'view', pinTool: false, panTool: false, areaTool: null }), tab)
      await app.sleep(250)
    }
    const arm = async (tool, mode, workbench) => {
      await reset()
      await app.run((a) => { window.__studio.workspace.getState().patchView(a.tab, { workbench: a.workbench }); window.__studio.actions.enterTool(a.tab, a.mode, a.tool) }, { tab, tool, mode, workbench })
    }
    const groupNames = () => app.run((s) => [...document.querySelectorAll(`${s} [role="group"], ${s} select, ${s} input[type="range"]`)].map((el) => el.getAttribute('aria-label')), dock)

    // --- No options row, ever ----------------------------------------------------------------------------------------------------------
    await arm('pen', 'comment', 'annotate')
    check('there is no tool options row under the toolbar', !(await exists('[data-frame="tool-options"]')))

    // --- Each armed tool brings its properties into the Inspector ---------------------------------------------------------------------
    const expected = [
      ['highlight', 'comment', 'annotate', ['Color']],
      ['pen', 'comment', 'annotate', ['Color', 'Opacity', 'Line width']],
      ['textbox', 'comment', 'annotate', ['Color', 'Text size']],
      ['stamp', 'comment', 'annotate', ['Stamp']],
      ['fs-text', 'fillsign', 'forms', ['Color', 'Text size']]
    ]
    for (const [tool, mode, wb, names] of expected) {
      await arm(tool, mode, wb)
      await app.waitFor((s) => !!document.querySelector(s), dock)
      await app.sleep(300)
      const got = (await groupNames()).filter((n) => names.includes(n))
      check(`arming ${tool} opens the Inspector on it with ${names.join(', ')}`, JSON.stringify(got) === JSON.stringify(names), JSON.stringify(await groupNames()))
    }

    // --- Values and the pin ----------------------------------------------------------------------------------------------------------
    await arm('pen', 'comment', 'annotate')
    await app.waitFor((s) => !!document.querySelector(`${s} [data-inspector="tool"]`), dock)
    check('the Inspector page is titled for the tool and names every setting', await app.run((s) => { const t = document.querySelector(s).textContent; return /Pen|Draw/.test(t) && /Color/.test(t) && /Opacity/.test(t) && /Line width/.test(t) }, dock))
    await shot('properties-pen')
    await app.run((s) => document.querySelector(`${s} [role="group"][aria-label="Color"] button[title="Green"]`).click(), dock)
    await app.run((s) => { const select = document.querySelector(`${s} select[aria-label="Line width"]`); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, '6'); select.dispatchEvent(new Event('change', { bubbles: true })) }, dock)
    await app.run((s) => { const range = document.querySelector(`${s} input[type="range"][aria-label="Opacity"]`); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(range, '40'); range.dispatchEvent(new Event('input', { bubbles: true })) }, dock)
    await app.waitFor(() => Math.abs(JSON.parse(localStorage.getItem('folio.tool-styles') ?? '{}').pen?.opacity - 0.4) < 0.02)
    check('a colour chosen in the Inspector is remembered for the tool', (await app.run(() => JSON.parse(localStorage.getItem('folio.tool-styles') ?? '{}').pen?.color))?.toLowerCase() === '#107c10')
    check('and so is the line width', (await app.run(() => JSON.parse(localStorage.getItem('folio.tool-styles') ?? '{}').pen?.width)) === 6)
    check('the Inspector has "Keep this tool selected" and it is off', await app.run((s) => { const box = [...document.querySelectorAll(`${s} input[type="checkbox"]`)].find((b) => b.parentElement?.textContent.includes('Keep this tool selected')); return !!box && !box.checked }, dock))
    await app.run((s) => [...document.querySelectorAll(`${s} input[type="checkbox"]`)].find((b) => b.parentElement?.textContent.includes('Keep this tool selected')).click(), dock)
    await app.sleep(150)
    check('ticking it pins the tool', (await view()).pin === true)

    // --- Changing tool: the dock follows, and another mode's panel does not stay behind ------------------------------------------------
    await reset()
    await app.run((id) => { window.__studio.workspace.getState().patchView(id, { workbench: 'annotate' }); window.__studio.actions.launchTool('measure') }, tab)
    await app.waitFor((s) => !!document.querySelector(`${s} section[aria-label]`), dock)
    let v = await view()
    check('Measure opens its panel', v.left === 'measure' && v.mode === 'measure', JSON.stringify(v))
    await app.run((id) => window.__studio.actions.enterTool(id, 'comment', 'pen'), tab)
    await app.waitFor((s) => !!document.querySelector(`${s} [data-inspector="tool"]`), dock)
    v = await view()
    check('choosing Pen after Measure closes the Measure panel and shows the pen in the Inspector', v.left === null && v.tool === 'pen' && (await exists(`${dock} [data-inspector="tool"]`)) && !/Measure (distance|perimeter|area)/.test(await app.run((s) => document.querySelector(s).textContent, dock)), JSON.stringify(v))

    check('and the dock is open only because the tool is armed (nothing stored)', (await view()).inspector === false)
    await app.run((s) => document.querySelector(`${s} button[aria-label="Close panel"], ${s} button[aria-label^="Close "]`).click(), dock)
    await app.sleep(300)
    v = await view()
    check('closing the tool\'s page puts the tool away: Select, nothing armed, and no dock left behind', v.tool === 'select' && v.mode === 'view' && !(await exists(dock)), JSON.stringify(v))
    // Select after Pen leaves no dock either (no "document details" page where the tool's page was).
    await app.run((id) => window.__studio.actions.enterTool(id, 'comment', 'pen'), tab)
    await app.waitFor((s) => !!document.querySelector(`${s} [data-inspector="tool"]`), dock)
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { tool: 'select' }), tab)
    await app.sleep(250)
    check('choosing Select after a tool takes the dock with it', !(await exists(dock)))

    // --- The Measure panel is named for the measuring tool ------------------------------------------------------------------------------
    await reset()
    await app.run((id) => { window.__studio.workspace.getState().patchView(id, { workbench: 'annotate' }); window.__studio.actions.launchTool('measure') }, tab)
    await app.waitFor((s) => !!document.querySelector(`${s} section[aria-label]`), dock)
    const heading = () => app.run((s) => document.querySelector(`${s} h2`)?.textContent.trim(), dock)
    for (const [tool, title] of [['measure-distance', 'Measure distance'], ['measure-perimeter', 'Measure perimeter'], ['measure-area', 'Measure area']]) {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { tool: a.tool }), { tab, tool })
      await app.sleep(200)
      check(`with ${tool} armed the Measure panel is titled "${title}"`, (await heading()) === title, String(await heading()))
    }

    // --- Redact and Measure: the panels carry the shared properties, no tool rows, no Done ----------------------------------------------
    await reset()
    await app.run((id) => { window.__studio.workspace.getState().patchView(id, { workbench: 'protect' }); window.__studio.actions.launchTool('redact') }, tab)
    await app.waitFor((s) => !!document.querySelector(`${s} [role="group"][aria-label="Fill"]`), dock)
    const redactText = await app.run((s) => document.querySelector(s).textContent, dock)
    check('the Redact panel shows Fill and Overlay text from the shared component', /Redaction/.test(redactText) && /Overlay text/.test(redactText), redactText.slice(0, 160))
    check('and no longer has its own tool rows, MARKING label or Done', !/Select a mark|MARKING/.test(redactText) && !(await app.run((s) => [...document.querySelectorAll(`${s} button`)].some((b) => b.textContent.trim() === 'Done'), dock)))
    await app.run((s) => document.querySelector(`${s} [role="group"][aria-label="Fill"] button[title="Red"]`).click(), dock)
    check('the fill chosen in the panel is the redaction fill', (await app.run(() => JSON.parse(localStorage.getItem('folio.redact-settings') ?? '{}').fill)) === '#E81123')
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { tool: 'redact-area', mode: 'redact' }), tab)
    await app.sleep(200)
    check('with Mark area armed the panel shows that fill pressed', await app.run((s) => document.querySelector(`${s} [role="group"][aria-label="Fill"] button[aria-pressed="true"]`)?.getAttribute('title') === 'Red', dock))
    await shot('properties-redact')
    await app.run((s) => document.querySelector(`${s} button[aria-label="Close panel"], ${s} button[aria-label^="Close "]`).click(), dock)
    await app.sleep(300)
    const closed = await view()
    check('closing the Redact panel ends the mode and puts the tool away', closed.mode === 'view' && closed.tool === 'select' && closed.left === null, JSON.stringify(closed))

    await reset()
    await app.run((id) => { window.__studio.workspace.getState().patchView(id, { workbench: 'annotate' }); window.__studio.actions.launchTool('measure') }, tab)
    await app.waitFor((s) => !!document.querySelector(`${s} section[aria-label]`), dock)
    await app.run((id) => window.__studio.workspace.getState().patchView(id, { tool: 'measure-distance', mode: 'measure' }), tab)
    await app.waitFor((s) => !!document.querySelector(`${s} select[aria-label="Line width"]`), dock)
    const measureText = await app.run((s) => document.querySelector(s).textContent, dock)
    check('the Measure panel shows the tool properties and the scale, without MEASURING or Done', /Appearance/.test(measureText) && /Scale/.test(measureText) && !/MEASURING/.test(measureText) && !(await app.run((s) => [...document.querySelectorAll(`${s} button`)].some((b) => b.textContent.trim() === 'Done'), dock)))
    await shot('properties-measure')
    await reset()
  }
}
