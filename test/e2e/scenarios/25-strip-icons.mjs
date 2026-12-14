// The toolbars' buttons: one button per job, one icon per button, one button lit for what is open.
//   - no two buttons (or split-menu entries) anywhere show the same icon, in a mode or across modes, and none shows the plain fallback page;
//   - the commands the mode table names all have an icon of their own;
//   - starting a tool lights exactly one button of its toolbar, the one that started it.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const MODES = ['read', 'annotate', 'edit', 'forms', 'pages', 'protect', 'convert']

export default {
  name: 'Toolbars: distinct icons, one button per job, one button lit',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'strip-icons.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    await app.setViewport(1800, 900, 1)

    const reset = async (workbench) => {
      await app.run((a) => window.__studio.workspace.getState().patchView(a.tab, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', organize: false, workbench: a.workbench }), { tab, workbench })
      await app.sleep(250)
    }

    // --- Icons -----------------------------------------------------------------------------------------------------------------------------------
    const noIcon = await app.run(() => {
      const { MODES, entryKeyOf } = window.__studio.modes
      const { hasCommandIcon } = window.__studio.commandIcons
      return MODES.flatMap((mode) => mode.groups.flatMap((group) => group.entries)).filter((entry) => entry.kind === 'command' && !hasCommandIcon(entry.id)).map((entry) => entryKeyOf(entry))
    })
    check('every command on a toolbar has an icon of its own (none falls back to the plain page)', noIcon.length === 0, noIcon.join(', '))

    const problems = []
    const everywhere = new Map()
    for (const mode of MODES) {
      await reset(mode)
      await shot(`strip-${mode}`)
      const strip = await app.run((m) => {
        const bar = document.querySelector(`[data-strip="${m}"]`)
        if (!bar) return null
        const icons = []
        for (const el of bar.querySelectorAll('[data-entry]')) {
          if (el.closest('[data-split]')) continue
          icons.push({ key: el.getAttribute('data-entry'), icon: el.innerHTML })
        }
        const splits = [...bar.querySelectorAll('[data-split]')].map((s) => s.getAttribute('data-split'))
        return { icons, splits, overflow: !!bar.querySelector('[data-overflow="true"]') }
      }, mode)
      if (!strip) {
        problems.push(`${mode}: no toolbar`)
        continue
      }
      if (strip.overflow) problems.push(`${mode}: buttons are hidden behind More at 1800 px`)
      // The entries of each split button's menu take part too (its main button shows one of them).
      for (const split of strip.splits) {
        await app.run((id) => document.querySelector(`[data-split="${id}"] button[aria-label$="more tools"]`).click(), split)
        await app.waitFor(() => !!document.querySelector('[role="menuitem"][data-entry]'))
        const menu = await app.run(() => [...document.querySelectorAll('[role="menuitem"][data-entry]')].map((el) => ({ key: el.getAttribute('data-entry'), icon: el.querySelector('.fui-MenuItem__icon')?.innerHTML ?? '' })))
        strip.icons.push(...menu)
        await app.click(700, 600)
        await app.waitFor(() => !document.querySelector('[role="menu"]'))
      }
      const seen = new Map()
      for (const { key, icon } of strip.icons) {
        if (!icon) problems.push(`${mode}: ${key} has no icon`)
        else if (seen.has(icon)) problems.push(`${mode}: ${key} and ${seen.get(icon)} show the same icon`)
        else if (everywhere.has(icon) && everywhere.get(icon) !== key) problems.push(`${key} (${mode}) and ${everywhere.get(icon)} show the same icon`)
        else seen.set(icon, key)
        if (icon && !everywhere.has(icon)) everywhere.set(icon, key)
      }
    }
    check('no two buttons (or split-menu entries) share an icon, in a mode or across modes', problems.length === 0, problems.join('\n'))

    // --- One button lit ---------------------------------------------------------------------------------------------------------------------------
    const starts = [
      ['annotate', 'command:measure.distance'],
      ['edit', 'command:edit.text'],
      ['protect', 'tool:redact-text'],
      ['protect', 'tool:redact-area'],
      ['protect', 'command:redact.find'],
      ['protect', 'command:protect.password'],
      ['protect', 'command:protect.sanitize'],
      ['pages', 'command:pages.organize'],
      ['convert', 'command:save.reduced'],
      ['convert', 'command:export.word'],
      ['forms', 'tool:fs-text'],
      ['forms', 'tool:fs-signature'],
      ['forms', 'tool:fs-initials']
    ]
    const lit = []
    for (const [mode, key] of starts) {
      await reset(mode)
      await app.waitFor((k) => !!document.querySelector(`[data-entry="${k}"]:not([disabled])`), key)
      await app.run((k) => document.querySelector(`[data-entry="${k}"]`).click(), key)
      await app.sleep(450)
      const on = await app.run(() => [...document.querySelectorAll('[data-frame="workbench"] [data-strip] button[aria-pressed="true"]')].map((el) => el.getAttribute('data-entry')))
      if (on.length !== 1 || on[0] !== key) lit.push(`${key}: lit ${on.length ? on.join(', ') : 'nothing'}`)
    }
    check('starting a tool lights one button of its toolbar, the one pressed', lit.length === 0, lit.join('\n'))
    // --- One look for "on" -------------------------------------------------------------------------------------------------------------------------
    const look = (key) => app.run((k) => { const el = document.querySelector(`[data-entry="${k}"]`); const c = getComputedStyle(el); return { background: c.backgroundColor, color: c.color, pressed: el.getAttribute('aria-pressed') } }, key)
    const looks = {}
    for (const [mode, key] of [['read', 'view:select'], ['annotate', 'tool:note'], ['annotate', 'command:measure.distance'], ['edit', 'command:edit.text'], ['protect', 'tool:redact-area']]) {
      await reset(mode)
      await app.run((k) => document.querySelector(`[data-entry="${k}"]`).click(), key)
      await app.sleep(350)
      looks[key] = await look(key)
    }
    const kinds = new Set(Object.values(looks).map((l) => `${l.background}|${l.color}`))
    check('a pointer, a drawing tool and a command all look the same when on', kinds.size === 1 && Object.values(looks).every((l) => l.pressed === 'true' && l.background !== 'rgba(0, 0, 0, 0)'), JSON.stringify(looks))
    await reset('read')
    await app.clearViewport()
  }
}
