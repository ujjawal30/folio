// The panel design language, checked on the screen in every state of the right-hand dock (phase 5d). The source rules in 19-kit stop
// the wrong pieces from being used; these check what the pieces do together:
//   - no dropdown in a panel except a unit picker
//   - radios only inside a ChoiceList
//   - a disabled Apply button always says why
//   - the Apply bar is on the bottom edge of the panel
//   - text boxes and selects fill the column of their row
//   - a row's label is one short line
//   - the title bar has the panel's icon, and a title
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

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
  ['redact-review', { leftPanel: 'redact', openForm: 'redact-review', mode: 'redact' }],
  ['redact-text', { leftPanel: 'redact', openForm: null, mode: 'redact', tool: 'redact-text' }],
  ['redact-area', { leftPanel: 'redact', openForm: null, mode: 'redact', tool: 'redact-area' }],
  ['redact-marks', { leftPanel: 'redact', openForm: null, mode: 'redact' }],
  ['convert', { leftPanel: 'convert', openForm: null }],
  ['esign', { leftPanel: 'esign', openForm: null }],
  ['organize', { leftPanel: 'organize', openForm: null, organize: true }],
  ['prepare-form', { leftPanel: 'prepare-form', openForm: null, mode: 'form' }],
  ['measure', { leftPanel: 'measure', openForm: null, mode: 'measure' }],
  ['tool-properties', { leftPanel: null, openForm: null, tool: 'highlight', inspectorOpen: true }],
  ['document', { leftPanel: null, openForm: null, tool: 'select', inspectorOpen: true }]
]

const INSPECT = () => {
  const dock = document.querySelector('[data-frame="inspector"]')
  if (!dock) return null
  const out = { dropdown: [], radio: [], reason: [], edge: [], fill: [], label: [], title: [] }
  // Dropdowns: only a unit picker may be one.
  for (const el of dock.querySelectorAll('select')) if (!/unit/i.test(el.getAttribute('aria-label') ?? '')) out.dropdown.push(el.getAttribute('aria-label') ?? 'select')
  // Radios: only inside a ChoiceList (a radio group).
  for (const el of dock.querySelectorAll('input[type="radio"]')) if (!el.closest('[role="radiogroup"]')) out.radio.push(el.getAttribute('aria-label') ?? 'radio')
  // A form's primary button: when it is off, the line above it says why.
  const form = dock.querySelector('[data-task-form]')
  if (form) {
    const apply = [...form.querySelectorAll('button')].find((b) => /^(Add|Apply|Remove selected|Reduce|Convert|Find|Mark|Draw|Attach|Unlock)/.test(b.textContent.trim()))
    const note = dock.querySelector('[data-apply-note]')?.textContent.trim() ?? ''
    if (apply?.disabled && note === '') out.reason.push(apply.textContent.trim())
    // The bar the button is in sticks to the bottom of the body it scrolls in: no padding under that body.
    const bar = [...form.querySelectorAll('*')].find((e) => getComputedStyle(e).position === 'sticky')
    let scroller = bar?.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    if (bar && scroller && getComputedStyle(scroller).paddingBottom !== '0px') out.edge.push(getComputedStyle(scroller).paddingBottom)
  }
  // Rows: a text box or select fills its column; the label is one line and short.
  for (const input of dock.querySelectorAll('.fui-Input:not([data-number-field]), .fui-Select')) {
    const cell = input.parentElement
    if (!cell || input.closest('.fui-Combobox') || input.closest('[role="radiogroup"]') || input.closest('dialog, [role="dialog"]')) continue
    // Only those that are the control of a PropertyRow: a direct child of a cell that sits in a two-column grid.
    const grid = cell.parentElement
    if (!grid || getComputedStyle(grid).display !== 'grid' || getComputedStyle(grid).gridTemplateColumns.split(' ').length !== 2) continue
    const a = input.getBoundingClientRect().width
    const b = cell.getBoundingClientRect().width
    if (b > 0 && Math.abs(a - b) > 3 && a < b) out.fill.push(`${input.querySelector('input,select')?.getAttribute('aria-label') ?? input.className.slice(0, 20)} ${Math.round(a)}/${Math.round(b)}`)
  }
  for (const grid of dock.querySelectorAll('section div')) {
    if (getComputedStyle(grid).display !== 'grid' || getComputedStyle(grid).gridTemplateColumns.split(' ').length !== 2) continue
    const first = grid.firstElementChild
    if (first && first.tagName === 'SPAN' && first.textContent.trim().length > 0) {
      const r = first.getBoundingClientRect()
      if (first.textContent.trim().length > 24 || r.height > 22) out.label.push(first.textContent.trim().slice(0, 30))
    }
  }
  // The title bar: an icon, then the title.
  const h2 = dock.querySelector('h2')
  const icon = h2?.previousElementSibling
  if (!h2 || !h2.textContent.trim() || !(icon && icon.matches('span[aria-hidden="true"]') && icon.querySelector('svg'))) out.title.push('no icon or title')
  return out
}

export default {
  name: 'Panel rules: every dock state follows the design language',
  async run({ app, check, pdfs, work, openDoc }) {
    const target = join(work, 'panel-rules.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    // The rules must notice what they look for: plant a fault of each kind in a form, look, and take them away again.
    await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: 'edit', openForm: 'header-footer', workbench: 'edit' }), { tab })
    await app.sleep(900)
    await app.run(() => {
      const dock = document.querySelector('[data-frame="inspector"]')
      const select = document.createElement('select')
      select.setAttribute('aria-label', 'Planted dropdown')
      select.className = '__plant'
      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.className = '__plant'
      dock.appendChild(select)
      dock.appendChild(radio)
      // The button is off and the reason line is gone.
      const button = [...dock.querySelectorAll('[data-task-form] button')].find((b) => /^Add header and footer/.test(b.textContent.trim()))
      button.disabled = true
      document.querySelector('[data-frame="inspector"] [data-apply-note]')?.remove()
      // A text box in a row becomes narrower than its column.
      const input = dock.querySelector('input[aria-label="Header, left"]')
      input.closest('.fui-Input').style.width = '60px'
      input.closest('.fui-Input').style.maxWidth = '60px'
      // A label that runs long.
      const grid = input.closest('.fui-Input').parentElement.parentElement
      grid.firstElementChild.textContent = 'A label that is far too long for one line'
      // The scrolling body gets padding under it.
      const bar = [...dock.querySelectorAll('[data-task-form] *')].find((e) => getComputedStyle(e).position === 'sticky')
      let scroller = bar.parentElement
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
      scroller.style.paddingBottom = '16px'
      // The icon leaves the title bar.
      dock.querySelector('h2').previousElementSibling?.remove()
    })
    const planted = await app.run(INSPECT)
    const seen = Object.entries(planted).filter(([, list]) => list.length > 0).map(([key]) => key)
    check('the rules see a planted dropdown, radio, missing reason, narrow box, long label, strip under the bar and missing icon', ['dropdown', 'radio', 'reason', 'edge', 'fill', 'label', 'title'].every((key) => seen.includes(key)), `seen: ${seen.join()}`)
    await app.run(() => {
      document.querySelectorAll('.__plant').forEach((el) => el.remove())
    })

    const problems = { dropdown: [], radio: [], reason: [], edge: [], fill: [], label: [], title: [] }
    for (const [name, patch] of STATES) {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', organize: false, workbench: 'edit' }), { tab })
      await app.sleep(250)
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, a.patch), { tab, patch })
      await app.sleep(650)
      const got = await app.run(INSPECT)
      if (!got) {
        problems.title.push(`${name}: no dock`)
        continue
      }
      for (const [key, list] of Object.entries(got)) if (list.length) problems[key].push(`${name}: ${list.join(', ')}`)
    }
    check('no dropdown in any panel except a unit picker', problems.dropdown.length === 0, problems.dropdown.join('\n'))
    check('radios only inside a ChoiceList', problems.radio.length === 0, problems.radio.join('\n'))
    check('a disabled Apply button always has its reason on the line above it', problems.reason.length === 0, problems.reason.join('\n'))
    check('the Apply bar sits on the bottom edge: nothing scrolls through a strip under it', problems.edge.length === 0, problems.edge.join('\n'))
    check('text boxes and selects fill the column of their row', problems.fill.length === 0, problems.fill.join('\n'))
    check('row labels are one short line', problems.label.length === 0, problems.label.join('\n'))
    check('every panel has its icon and a title in the title bar', problems.title.length === 0, problems.title.join('\n'))
  }
}
