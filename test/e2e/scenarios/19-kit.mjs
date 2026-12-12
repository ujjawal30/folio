// The panel pieces of the kit (phase O1): each piece on the specimen page behaves and is named as the screens will rely on, the
// two panels fit at the Inspector's narrowest width, and a ratchet stops new hand-built swatches and capital-letter section labels.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { projectRoot } from '../lib/app.mjs'

const SRC = join(projectRoot, 'src/renderer/src')

/** Files that still build their own colour dots, with how many rows each has. Empty since phase O5: nothing outside `ui/` may add one. */
const SWATCH_ALLOWED = {}
/** Files that still hand-roll the small capital-letter section label. Empty since phase O5 for the same reason. */
const UPPER_ALLOWED = []

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (path.endsWith('.tsx')) out.push(path)
  }
  return out
}

export default {
  name: 'Kit: panel pieces, narrow fit, ratchet',
  async run({ app, check, shot }) {
    // --- Ratchet (reads the source) -------------------------------------------------------------------------------------------------------
    const swatchCounts = {}
    const upper = []
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file).replaceAll('\\', '/')
      if (rel.startsWith('ui/')) continue
      const text = readFileSync(file, 'utf8')
      const swatches = (text.match(/aria-label=\{`(Color|Fill|Background) \$/g) ?? []).length
      if (swatches > 0) swatchCounts[rel] = swatches
      if (text.includes("letterSpacing: '0.04em'")) upper.push(rel)
    }
    const swatchProblems = Object.entries(swatchCounts).filter(([rel, n]) => n > (SWATCH_ALLOWED[rel] ?? 0)).map(([rel, n]) => `${rel}: ${n} (allowed ${SWATCH_ALLOWED[rel] ?? 0})`)
    const upperProblems = upper.filter((rel) => !UPPER_ALLOWED.includes(rel))
    check('no screen outside ui/ builds a new colour-dot row (use ColorSwatches)', swatchProblems.length === 0, swatchProblems.join('\n'))
    check('no screen outside ui/ adds a capital-letter section label (use SectionTitle)', upperProblems.length === 0, upperProblems.join('\n'))
    console.log(`    still to convert: ${Object.values(swatchCounts).reduce((a, b) => a + b, 0)} colour-dot rows in ${Object.keys(swatchCounts).length} files, ${upper.length} capital-letter labels`)

    // --- The panel design language (README: "The panel design language"): rules the source must keep --------------------------------------
    // They apply to the right-hand panels: everything in viewer/panels, the inspectors, and the Measure controls. Each allowance names why
    // it is there and may only shrink.
    const PANEL_FILES = (rel) => rel.startsWith('viewer/panels/') || ['viewer/AnnotationInspector.tsx', 'viewer/DocumentInspector.tsx', 'viewer/ToolProperties.tsx', 'viewer/ModeControls.tsx'].includes(rel)
    const RULES = [
      { name: 'a native Select (short choices are a Segmented track, long ones a Combobox)', pattern: /<Select\b/g, allowed: { 'viewer/ModeControls.tsx': 3 /* unit pickers: a unit, not a choice among a few words */ } },
      { name: 'a hand-built radio (a choice is a ChoiceList or a Segmented track)', pattern: /<RadioGroup\b|<Radio\b/g, allowed: {} },
      { name: 'a bare Checkbox (use CheckOption, which has a line of explanation)', pattern: /<Checkbox\b/g, allowed: {} },
      { name: 'an outline button (a command is an ActionButton)', pattern: /appearance="outline"/g, allowed: {} },
      { name: 'a hand-built section title (use FormSection or SectionTitle)', pattern: /<Text\b[^>]*\bweight="semibold"[^>]*\bsize=\{[34]\d\d\}|<Text\b[^>]*\bsize=\{[34]\d\d\}[^>]*\bweight="semibold"/g, allowed: { 'viewer/panels/OrganizePanel.tsx': 1 /* the line that says which pages are chosen */ } }
    ]
    const broken = []
    const found = {}
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file).replaceAll('\\', '/')
      if (!PANEL_FILES(rel)) continue
      const text = readFileSync(file, 'utf8')
      for (const rule of RULES) {
        const n = (text.match(rule.pattern) ?? []).length
        if (n > 0) found[rule.name] = (found[rule.name] ?? 0) + n
        if (n > (rule.allowed[rel] ?? 0)) broken.push(`${rel}: ${n} x ${rule.name} (allowed ${rule.allowed[rel] ?? 0})`)
      }
    }
    check('the right-hand panels keep the design language in the source (no dropdown for a short choice, hand-built radio, bare checkbox, outline button or hand-built section title)', broken.length === 0, broken.join('\n'))
    const noIcon = []
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file).replaceAll('\\', '/')
      if (rel === 'ui/Panels.tsx') continue
      const text = readFileSync(file, 'utf8')
      for (let at = text.indexOf('<PanelHeader'); at >= 0; at = text.indexOf('<PanelHeader', at + 1)) {
        if (!/\bicon=/.test(text.slice(at, at + 500))) noIcon.push(`${rel} at ${text.slice(0, at).split('\n').length}`)
      }
    }
    check('every panel title bar is given its icon', noIcon.length === 0, noIcon.join('\n'))

    // --- The specimen ---------------------------------------------------------------------------------------------------------------------
    await app.run(() => window.__studio.uiSpecimen.useSpecimen.setState({ open: true }))
    await app.waitFor(() => !!document.querySelector('[data-frame="specimen"] [data-specimen="properties"]'))
    const props = '[data-frame="specimen"] [data-specimen="properties"]'
    const form = '[data-frame="specimen"] [data-specimen="form"]'
    await app.sleep(300)
    await shot('kit-specimen')

    const swatchInfo = await app.run((s) => {
      const group = document.querySelector(`${s} [role="group"][aria-label="Color"]`)
      const buttons = [...group.querySelectorAll('button')]
      return { count: buttons.length, names: buttons.map((b) => b.getAttribute('aria-label')), pressed: buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('aria-label')), custom: !!group.querySelector('input[type="color"][aria-label="Custom color"]') }
    }, props)
    check('ColorSwatches: eight dots named "Color: <name>", one pressed, and an Custom color picker', swatchInfo.count === 8 && swatchInfo.names.every((n) => /^Color: \S/.test(n)) && swatchInfo.pressed.length === 1 && swatchInfo.custom, JSON.stringify(swatchInfo))
    const kept = await app.run((s) => {
      const button = document.querySelector(`${s} [role="group"][aria-label="Color"] button[aria-label="Color: Blue"]`)
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      button.dispatchEvent(event)
      button.click()
      return { prevented: event.defaultPrevented, pressed: button.getAttribute('aria-pressed') }
    }, props)
    await app.sleep(100)
    const nowPressed = await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Color"] button[aria-pressed="true"]`)].map((b) => b.getAttribute('aria-label')), props)
    check('clicking a dot makes it the current one, and pressing the mouse does not steal focus from the page', kept.prevented && nowPressed.length === 1 && nowPressed[0] === 'Color: Blue', JSON.stringify({ kept, nowPressed }))
    const fills = await app.run((s) => [...document.querySelectorAll(`${s} [role="group"][aria-label="Fill"] button`)].map((b) => b.getAttribute('aria-label')), props)
    check('the fill palette is the same component: four dots named "Fill: <name>"', fills.length === 4 && fills.every((n) => /^Fill: \S/.test(n)), fills.join())

    const opacity = await app.run((s) => ({ slider: !!document.querySelector(`${s} input[type="range"][aria-label="Opacity"]`), text: [...document.querySelectorAll(`${s} span, ${s} div`)].some((el) => el.children.length === 0 && el.textContent.trim() === '50%') }), props)
    check('OpacityField: a slider named Opacity with its percentage beside it', opacity.slider && opacity.text, JSON.stringify(opacity))
    const sizes = await app.run((s) => ({ line: [...(document.querySelector(`${s} select[aria-label="Line width"]`)?.options ?? [])].map((o) => o.value).join(), text: [...(document.querySelector(`${s} select[aria-label="Text size"]`)?.options ?? [])].map((o) => o.value).join() }), props)
    check('SizeField: "Line width" and "Text size" are named for what they set, over the shared lists', sizes.line === '1,1.5,2,3,4,6,8,12' && sizes.text === '8,10,12,14,16,18,24,32,48', JSON.stringify(sizes))
    const odd = await app.run((s) => [...(document.querySelector(`${s} select[aria-label="Text size"]`)?.options ?? [])].map((o) => o.value).join(), form)
    check('a size that is not in the list is still offered and selected (14 among 36 to 120)', odd.split(',').includes('14') && odd.split(',')[0] === '14', odd)

    const scope = await app.run((s) => ({ radios: [...document.querySelectorAll(`${s} [role="group"][aria-label="Pages"] button`)].map((b) => b.textContent.trim()), pages: document.querySelector(`${s} input[aria-label="Page range"]`)?.value }), form)
    check('PageScopeField: "All 12 pages" and "Only these pages", and the range box shows for a range', scope.radios.join('|') === 'All 12 pages|Only these pages' && scope.pages === '1-3, 5', JSON.stringify(scope))

    const primary = await app.run((s) => (() => {
      // A primary button is the one painted in the brand colour; resolve that colour through a probe element.
      const probe = document.createElement('div')
      probe.style.backgroundColor = 'var(--colorBrandBackground)'
      document.querySelector(s).appendChild(probe)
      const brand = getComputedStyle(probe).backgroundColor
      probe.remove()
      return [...document.querySelectorAll(`${s} button`)].filter((b) => getComputedStyle(b).backgroundColor === brand).map((b) => b.textContent.trim())
    })(), form)
    const footerVisible = await app.run((s) => {
      const root = document.querySelector(s)
      const apply = [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add watermark')
      const box = root.getBoundingClientRect()
      const r = apply.getBoundingClientRect()
      return r.bottom <= box.bottom + 1 && r.top >= box.top
    }, form)
    check('the task form has one primary button, Add watermark, and its footer is inside the panel', footerVisible && primary.length === 1 && primary[0] === 'Add watermark', JSON.stringify({ primary, footerVisible }))

    const heads = await app.run(() => [...document.querySelectorAll('[data-frame="specimen"] h2')].map((h) => h.textContent.trim()))
    check('all three panels use the shared header (a title, with Close last)', heads.join('|') === 'Highlight|Add watermark|Header and footer', heads.join('|'))
    const sections = await app.run(() => [...document.querySelectorAll('[data-frame="specimen"] section h3, [data-frame="specimen"] section > span')].map((el) => el.textContent.trim()).filter(Boolean))
    const capitals = sections.filter((t) => !(t === t.toLowerCase() || t !== t.toUpperCase()))
    check('section titles are sentence case', capitals.length === 0, capitals.join('|'))

    // --- The pieces phase 5b added (third specimen panel) -----------------------------------------------------------------------------
    const pieces = '[data-frame="specimen"] [data-specimen="pieces"]'
    const q = (fn, arg) => app.run(fn, arg ?? pieces)
    const context = await q((p) => { const e = document.querySelector(`${p} [role="status"][aria-label="Context"]`); return e ? e.textContent : null })
    check('PanelContext: a title and a detail line right after the title bar', !!context && /Header and footer/.test(context) && /report\.pdf, 12 pages/.test(context), String(context))

    const pages = await q((p) => [...document.querySelectorAll(`${p} [role="group"][aria-label="Pages"] button`)].map((b) => b.textContent.trim() + ':' + b.getAttribute('aria-pressed')))
    check('PageScopeField is a two-button track (not radios), the chosen one pressed', pages.join('|') === 'All 12 pages:false|Only these pages:true' && (await q((p) => document.querySelectorAll(`${p} [role="group"][aria-label="Pages"] input[type="radio"]`).length)) === 0, pages.join('|'))

    const grid = await q((p) => { const g = document.querySelector(`${p} [role="group"][aria-label="Position"]`); const b = [...(g?.querySelectorAll('button') ?? [])]; return { count: b.length, pressed: b.filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.getAttribute('aria-label')), disabled: b.filter((x) => x.disabled).map((x) => x.getAttribute('aria-label')) } })
    check('PositionGrid: nine places, the chosen one pressed, the ones not allowed disabled', grid.count === 9 && grid.pressed.join() === 'Bottom right' && grid.disabled.join() === 'Middle left,Middle center,Middle right', JSON.stringify(grid))
    await q((p) => document.querySelector(`${p} [role="group"][aria-label="Position"] button[aria-label="Top center"]`).click())
    await app.sleep(150)
    check('choosing a place makes it the only pressed one', (await q((p) => [...document.querySelectorAll(`${p} [role="group"][aria-label="Position"] button[aria-pressed="true"]`)].map((x) => x.getAttribute('aria-label')).join())) === 'Top center')

    const widths = await q((p) => { const w = (sel) => Math.round(document.querySelector(`${p} ${sel}`).getBoundingClientRect().width); return { text: w('input[aria-label="Prefix"]') , select: w('select[aria-label="Digits"]') } })
    check('a text box in a row is as wide as the select under it (controls fill their column)', Math.abs(widths.text - widths.select) <= 3, JSON.stringify(widths))

    const choices = await q((p) => { const r = [...document.querySelectorAll(`${p} [role="radiogroup"][aria-label="Quality"] input[type="radio"]`)]; return { count: r.length, checked: r.filter((x) => x.checked).length } })
    check('ChoiceList: three choices, one chosen (boxed rows)', choices.count === 3 && choices.checked === 1, JSON.stringify(choices))

    const text = await q((p) => ({ font: !!document.querySelector(`${p} input[aria-label="Font"]`), size: !!document.querySelector(`${p} [role="group"][aria-label="Font size"] input`), style: [...document.querySelectorAll(`${p} [role="group"][aria-label="Character style"] button`)].map((b) => b.getAttribute('aria-label')).join(), colours: document.querySelectorAll(`${p} [role="group"][aria-label="Text color"] button`).length }))
    check('TextStyleFields: font, size, bold / italic / underline and colours, the same pieces as the Edit panel', text.font && text.size && text.style === 'Bold,Italic,Underline' && text.colours >= 8, JSON.stringify(text))

    const note = () => q((p) => document.querySelector(`${p} [data-apply-note]`)?.textContent ?? null)
    check('ApplyBar says what it will do', (await note()) === 'Adds to all 12 pages', String(await note()))
    await q((p) => [...document.querySelectorAll(`${p} label`)].find((l) => l.textContent.trim() === 'Apply is off').click())
    await app.sleep(150)
    const off = await q((p) => ({ note: document.querySelector(`${p} [data-apply-note]`)?.textContent ?? null, disabled: [...document.querySelectorAll(`${p} button`)].find((b) => b.textContent.trim() === 'Add header and footer')?.disabled }))
    check('and, when disabled, why', off.disabled === true && off.note === 'Type something in a header or footer first.', JSON.stringify(off))

    const disc = async () => q((p) => { const b = [...document.querySelectorAll(`${p} button`)].find((x) => x.textContent.trim() === 'More options'); return { expanded: b.getAttribute('aria-expanded'), pressed: b.getAttribute('aria-pressed'), open: !!document.querySelector(`${p} #specimen-more`) } })
    const closed = await disc()
    await q((p) => [...document.querySelectorAll(`${p} button`)].find((x) => x.textContent.trim() === 'More options').click())
    await app.sleep(150)
    const opened = await disc()
    check('Disclosure: closed, then open and pressed with its box under it', closed.expanded === 'false' && !closed.open && opened.expanded === 'true' && opened.pressed === 'true' && opened.open, JSON.stringify({ closed, opened }))
    check('the opacity slider moves in single percent steps (a plain rail, no tick marks)', await app.run((s) => document.querySelector(`${s} input[type="range"][aria-label="Opacity"]`)?.step === '1', props))
    await shot('kit-specimen-pieces')

    // --- The narrowest the Inspector goes (280 px) -------------------------------------------------------------------------------------
    const spill = []
    for (const name of ['properties', 'form', 'pieces']) {
      const result = await app.run((a) => {
        const el = document.querySelector(`[data-frame="specimen"] [data-specimen="${a.name}"]`)
        el.style.width = '280px'
        const box = el.getBoundingClientRect()
        const offenders = []
        for (const child of el.querySelectorAll('*')) {
          const r = child.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(`${child.tagName.toLowerCase()} "${(child.getAttribute('aria-label') || child.textContent || '').trim().slice(0, 24)}"`)
        }
        return offenders.slice(0, 4)
      }, { name })
      if (result.length) spill.push(`${name}: ${result.join(', ')}`)
    }
    check('all three panels fit at 280 px with nothing spilling out', spill.length === 0, spill.join('\n'))

    // --- Compact density -------------------------------------------------------------------------------------------------------------------
    const heightOf = () => app.run((s) => Math.round(document.querySelector(`${s} select[aria-label="Line width"]`).getBoundingClientRect().height), props)
    const comfortable = await heightOf()
    await app.run(() => window.__studio.uiSpecimen && document.documentElement.setAttribute('data-density', 'compact'))
    await app.sleep(200)
    const compact = await heightOf()
    check('the pieces follow the density setting (a select is no taller when compact)', compact <= comfortable, `${comfortable} -> ${compact}`)
    await shot('kit-specimen-compact')
    await app.run(() => document.documentElement.setAttribute('data-density', 'comfortable'))
    await app.run(() => window.__studio.uiSpecimen.useSpecimen.setState({ open: false }))
    await app.waitFor(() => !document.querySelector('[data-frame="specimen"]'))
  }
}
