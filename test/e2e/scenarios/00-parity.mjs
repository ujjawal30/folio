// Parity: every command and every tool in the app is placed somewhere in the window, so a redesign
// cannot silently drop a feature. "Placed" means: in a workbench mode, in the fixed chrome (app menu, workbench
// bar, Navigator, status bar), in the current app menu, or on the reviewed palette-only list (commands/modes.ts).
// It also checks the other direction: nothing in the mode table names a command that does not exist.

/** The page tools the old quick palette placed (it is gone). Kept here on purpose, as the baseline to guard. */
const PALETTE_PAGE_TOOLS = [
  'note', 'textbox', 'highlight', 'underline', 'strikeout', 'squiggly', 'pen', 'line', 'arrow', 'rectangle', 'ellipse', 'stamp',
  'fs-text', 'fs-cross', 'fs-check', 'fs-dot', 'fs-rect', 'fs-line', 'fs-date', 'fs-signature', 'fs-initials'
]
const PALETTE_VIEW_TOOLS = ['select', 'pan', 'zoom', 'snapshot']

/** Option forms that have their own registry command, so a mode places the command instead of the form. */
const FORM_HAS_COMMAND = {
  compress: 'save.reduced',
  protect: 'protect.password',
  sanitize: 'protect.sanitize',
  'redact-find': 'redact.find',
  'redact-apply': 'redact.apply',
  stamp: 'tool.stamp'
}

export default {
  name: 'Parity of commands, tools and tool-panel items with the mode table',
  async run({ app, check }) {
    const data = await app.run(() => {
      const studio = window.__studio
      const flatten = (nodes) => nodes.flatMap((node) => (node.kind === 'item' ? [node.command] : node.kind === 'submenu' ? flatten(node.items) : []))
      return {
        commands: studio.commands.allCommands().map((command) => command.id),
        tools: studio.sharedTools.TOOLS.map((tool) => ({ id: tool.id, hidden: !!tool.hidden, panel: tool.panel ?? [] })),
        menuCommands: [...flatten(studio.menus.MAIN_MENU), ...flatten(studio.menus.CREATE_MENU)],
        placed: [...studio.modes.placedCommandIds()],
        modes: studio.modes.MODES,
        paletteOnly: studio.modes.PALETTE_ONLY,
        toolVia: studio.modes.TOOL_VIA
      }
    })

    const known = new Set(data.commands)
    const placed = new Set([...data.placed, ...data.menuCommands])

    check(`the registry has commands (${data.commands.length})`, data.commands.length > 80)

    const unplaced = data.commands.filter((id) => !placed.has(id))
    check('every command is placed in a mode, the chrome, the app menu or the palette-only list', unplaced.length === 0, `Not placed: ${unplaced.join(', ')}`)

    const unknownInTable = data.placed.filter((id) => !known.has(id))
    check('every command named in the mode table exists in the registry', unknownInTable.length === 0, `Unknown: ${unknownInTable.join(', ')}`)

    const unknownInMenus = data.menuCommands.filter((id) => !known.has(id))
    check('every command named in the app menus exists in the registry', unknownInMenus.length === 0, `Unknown: ${unknownInMenus.join(', ')}`)

    const modeEntries = data.modes.flatMap((mode) => mode.groups.flatMap((group) => group.entries))
    const inModes = new Set(modeEntries.filter((entry) => entry.kind === 'command').map((entry) => entry.id))

    // A tool is opened from a mode by its own button, or (when a button of the strip already does what the launcher does) by the
    // entry TOOL_VIA names for it. Never both: that was two buttons for one job.
    const keyOf = (entry) => (entry.kind === 'command' ? `command:${entry.id}` : entry.kind === 'page-tool' ? `tool:${entry.tool}` : entry.kind === 'view-tool' ? `view:${entry.action}` : `form:${entry.form}`)
    const entryKeys = new Set(modeEntries.map(keyOf))
    const toolsMissing = data.tools.filter((tool) => !inModes.has(`tool.${tool.id}`) && !data.toolVia[tool.id]).map((tool) => tool.id)
    check(`every tool (${data.tools.length}, including hidden ones) is opened from a mode`, toolsMissing.length === 0, `Not in any mode: ${toolsMissing.join(', ')}`)
    const viaBroken = Object.entries(data.toolVia).filter(([, key]) => !entryKeys.has(key)).map(([id, key]) => `${id} -> ${key}`)
    check('every tool without a button of its own names a stand-in that is on a strip', viaBroken.length === 0, viaBroken.join(', '))
    const viaAndButton = Object.keys(data.toolVia).filter((id) => inModes.has(`tool.${id}`))
    check('and none of them has a button as well (one button per job)', viaAndButton.length === 0, viaAndButton.join(', '))
    const viaUnknown = Object.keys(data.toolVia).filter((id) => !data.tools.some((tool) => tool.id === id))
    check('and none names a tool that does not exist', viaUnknown.length === 0, viaUnknown.join(', '))

    const toolCommandsMissing = data.tools.filter((tool) => !known.has(`tool.${tool.id}`)).map((tool) => tool.id)
    check('every tool has its `tool.<id>` command', toolCommandsMissing.length === 0, toolCommandsMissing.join(', '))

    const panelCommands = data.tools.flatMap((tool) => tool.panel.flatMap((section) => section.items.map((item) => item.command).filter(Boolean)))
    const panelUnknown = panelCommands.filter((id) => !known.has(id))
    check('every command used in a tool panel exists', panelUnknown.length === 0, panelUnknown.join(', '))
    const panelUnplaced = [...new Set(panelCommands)].filter((id) => !placed.has(id))
    check('every command a tool panel offers is placed', panelUnplaced.length === 0, `Not placed: ${panelUnplaced.join(', ')}`)

    const formsInPanels = [...new Set(data.tools.flatMap((tool) => tool.panel.flatMap((section) => section.items.map((item) => item.form).filter(Boolean))))]
    const formEntries = new Set(modeEntries.filter((entry) => entry.kind === 'form').map((entry) => entry.form))
    const formsMissing = formsInPanels.filter((form) => !formEntries.has(form) && !(FORM_HAS_COMMAND[form] && placed.has(FORM_HAS_COMMAND[form])))
    check(`every in-panel option form (${formsInPanels.length}) is reachable from a mode`, formsMissing.length === 0, `Not reachable: ${formsMissing.join(', ')}`)

    const pageTools = new Set(modeEntries.filter((entry) => entry.kind === 'page-tool').map((entry) => entry.tool))
    const pageToolsMissing = PALETTE_PAGE_TOOLS.filter((tool) => !pageTools.has(tool))
    check(`every quick-palette page tool (${PALETTE_PAGE_TOOLS.length}) is in a mode`, pageToolsMissing.length === 0, `Missing: ${pageToolsMissing.join(', ')}`)

    const viewTools = new Set(modeEntries.filter((entry) => entry.kind === 'view-tool').map((entry) => entry.action))
    const viewToolsMissing = PALETTE_VIEW_TOOLS.filter((tool) => !viewTools.has(tool))
    check('select, pan, marquee zoom and snapshot are in a mode', viewToolsMissing.length === 0, `Missing: ${viewToolsMissing.join(', ')}`)

    check('the palette-only list is reviewed and empty or all valid', data.paletteOnly.every((id) => known.has(id)))
  }
}
