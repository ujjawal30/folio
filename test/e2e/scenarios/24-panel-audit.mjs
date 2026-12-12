// Panel audit (phase O6): every state the right-hand dock can be in, at the narrowest, a middle and the widest dock, must fit (nothing
// spills sideways), name every control, and have a tab order that follows the reading order.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'

const WIDTHS = [280, 400, 520]

export default {
  name: 'Panel audit: fit, names and tab order in every dock state',
  async run({ app, check, pdfs, work, openDoc, shot }) {
    const target = join(work, 'audit.pdf')
    copyFileSync(pdfs.report, target)
    const tab = await openDoc(target)
    const dock = '[data-frame="inspector"]'

    // Every state: a tool panel with its form, a panel of a mode, the armed tool's properties, and the document.
    const states = await app.run(() => {
      const out = []
      for (const tool of window.__studio.sharedTools.TOOLS) for (const section of tool.panel ?? []) for (const item of section.items) if (item.form) out.push({ name: `${tool.id} / ${item.form}`, panel: tool.id, form: item.form })
      out.push({ name: 'convert', panel: 'convert' }, { name: 'esign', panel: 'esign' })
      out.push({ name: 'edit (text mode)', launch: 'edit' }, { name: 'redact (mode)', launch: 'redact' }, { name: 'measure (mode)', launch: 'measure' }, { name: 'organize', launch: 'organize' }, { name: 'prepare-form (mode)', launch: 'prepare-form' })
      out.push({ name: 'properties of the pen', armed: 'pen' }, { name: 'document', document: true })
      return out
    })

    const reset = async () => {
      await app.run((id) => window.__studio.workspace.getState().patchView(id, { leftPanel: null, openForm: null, inspectorOpen: false, mode: 'view', tool: 'select', organize: false, panTool: false, areaTool: null }), tab)
      await app.sleep(200)
    }
    const open = async (state) => {
      await reset()
      await app.run((a) => {
        const w = window.__studio.workspace.getState()
        if (a.state.launch) window.__studio.actions.launchTool(a.state.launch)
        else if (a.state.armed) { w.patchView(a.tab, { workbench: 'annotate' }); window.__studio.actions.enterTool(a.tab, 'comment', a.state.armed); w.patchView(a.tab, { inspectorOpen: true }) }
        else if (a.state.document) w.patchView(a.tab, { inspectorOpen: true })
        else w.patchView(a.tab, { leftPanel: a.state.panel, openForm: a.state.form ?? null })
      }, { state, tab })
      await app.waitFor((s) => !!document.querySelector(s), dock)
      await app.sleep(350)
    }

    const inspect = () =>
      app.run((s) => {
        const root = document.querySelector(s)
        const box = root.getBoundingClientRect()
        const visible = (el) => {
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) return false
          for (let n = el; n && n !== root.parentElement; n = n.parentElement) {
            const st = getComputedStyle(n)
            if (st.visibility === 'hidden' || st.display === 'none') return false
          }
          return true
        }
        const nameOf = (el) => {
          const by = el.getAttribute('aria-labelledby')
          if (by && by.split(' ').some((id) => document.getElementById(id)?.textContent.trim())) return true
          if (el.getAttribute('aria-label')?.trim() || el.getAttribute('title')?.trim()) return true
          if (el.textContent.trim()) return true
          if (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent.trim()) return true
          if (el.closest('label')?.textContent.trim()) return true
          if (el.placeholder?.trim()) return true
          if (el.querySelector('img[alt]:not([alt=""])')) return true
          return false
        }
        const offenders = []
        for (const child of root.querySelectorAll('*')) {
          if (child.closest('[role="separator"]')) continue
          const r = child.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) continue
          if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(`${child.tagName.toLowerCase()} "${(child.getAttribute('aria-label') || child.textContent || '').trim().slice(0, 24)}"`)
        }
        const controls = [...root.querySelectorAll('button, input:not([type="hidden"]), select, textarea, [role="slider"], [role="switch"], [role="radio"], [role="checkbox"], a[href]')].filter(visible)
        const unnamed = controls.filter((el) => !nameOf(el)).map((el) => `${el.tagName.toLowerCase()}${el.getAttribute('type') ? `[${el.getAttribute('type')}]` : ''}`)
        // A footer that sticks to the bottom of the panel sits wherever the panel is scrolled to, so its position says nothing about the
        // order: it is checked differently (it must come last in the tab order, after everything it follows).
        const sticky = (el) => { for (let n = el; n && n !== root; n = n.parentElement) if (getComputedStyle(n).position === 'sticky') return true; return false }
        const all = controls.filter((el) => !el.disabled && el.tabIndex >= 0)
        const tabbable = all.filter((el) => !sticky(el))
        const backwards = []
        const firstSticky = all.findIndex((el) => sticky(el))
        if (firstSticky >= 0 && all.slice(firstSticky).some((el) => !sticky(el))) backwards.push('a control comes after the sticky footer')
        for (let i = 1; i < tabbable.length; i++) {
          const a = tabbable[i - 1].getBoundingClientRect()
          const b = tabbable[i].getBoundingClientRect()
          if (b.top < a.top - 8 - 0.5 * a.height) backwards.push(`"${(tabbable[i - 1].getAttribute('aria-label') || tabbable[i - 1].textContent).trim().slice(0, 18)}" then "${(tabbable[i].getAttribute('aria-label') || tabbable[i].textContent).trim().slice(0, 18)}"`)
        }
        const heading = root.querySelector('h2')
        const icon = !!heading && !!heading.previousElementSibling?.matches('span[aria-hidden="true"]') && !!heading.previousElementSibling.querySelector('svg')
        return { icon, width: Math.round(box.width), offenders: offenders.slice(0, 3), unnamed: [...new Set(unnamed)], backwards: backwards.slice(0, 3), controls: controls.length }
      }, dock)

    // The audit must notice what it looks for: plant a control with no name, an element wider than the dock, and a control that comes
    // later in the tab order but sits higher up the panel, then take them away again.
    await open(states.find((state) => state.document))
    await app.run((s) => {
      const root = document.querySelector(s)
      const host = root.querySelector('section') ?? root
      const later = document.createElement('button'); later.textContent = 'probe later'; later.style.cssText = 'display:block;margin-top:40px'
      const earlier = document.createElement('button'); earlier.textContent = 'probe earlier'; earlier.style.cssText = 'position:absolute;top:2px;left:2px;z-index:9'
      const nameless = document.createElement('button'); nameless.className = '__probe'; nameless.style.cssText = 'display:block;width:20px;height:20px'
      const wide = document.createElement('div'); wide.style.cssText = 'width:900px;height:10px'; wide.textContent = 'x'
      for (const el of [later, earlier, nameless, wide]) { el.classList.add('__probe'); host.appendChild(el) }
    }, dock)
    const planted = await inspect()
    await app.run(() => document.querySelectorAll('.__probe').forEach((el) => el.remove()))
    check('the audit itself notices an unnamed control, an element that spills, and a tab order that jumps back up', planted.unnamed.length > 0 && planted.offenders.length > 0 && planted.backwards.length > 0, JSON.stringify(planted))

    const problems = { spill: [], unnamed: [], order: [], icon: [] }
    let controlsSeen = 0
    for (const width of WIDTHS) {
      await app.run((w) => localStorage.setItem('folio.inspector-width', String(w)), width)
      for (const state of states) {
        await open(state)
        const info = await inspect()
        controlsSeen += info.controls
        const where = `${state.name} @${width}`
        if (info.offenders.length) problems.spill.push(`${where} (${info.width}px): ${info.offenders.join(', ')}`)
        if (info.unnamed.length) problems.unnamed.push(`${where}: ${info.unnamed.join(', ')}`)
        if (info.backwards.length) problems.order.push(`${where}: ${info.backwards.join('; ')}`)
        if (!info.icon && width === 400) problems.icon.push(state.name)
      }
      if (width === 280) await shot('audit-narrow')
    }
    await app.run(() => localStorage.removeItem('folio.inspector-width'))
    await reset()
    console.log(`    audited ${states.length} states at ${WIDTHS.join(', ')} px: ${controlsSeen} controls`)
    check(`nothing spills sideways in any of ${states.length} dock states at ${WIDTHS.join(', ')} px`, problems.spill.length === 0, problems.spill.slice(0, 12).join('\n'))
    check('every dock state has the panel\'s icon in its title bar', problems.icon.length === 0, problems.icon.join(', '))
    check('every control in every dock state has a name for a screen reader', problems.unnamed.length === 0, problems.unnamed.slice(0, 12).join('\n'))
    check('the tab order in every dock state follows the reading order (never jumps back up the panel)', problems.order.length === 0, problems.order.slice(0, 12).join('\n'))
  }
}
