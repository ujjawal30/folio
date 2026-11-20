import { useSettings } from '../store/preferences'
import { allCommands, getCommand, runCommand } from './registry'

/**
 * Rebinding shortcuts. The command registry holds each command's default shortcut and the key handler in `App`
 * still carries the defaults; the user's changes live in the settings (`shortcuts`: command id to combo). This
 * module writes them onto the registry (so menus, tooltips, the palette and the shortcuts list show the new keys)
 * and gives the key handler one function to ask first: `handleRebound(event)` runs a command whose keys were moved
 * and swallows the old keys of a command that was moved away from them.
 */

/** Commands whose keys the editors, the browser or a mouse gesture share, so they stay as they are. */
const LOCKED = new Set(['edit.undo', 'edit.redo', 'edit.copy', 'edit.findPrevious', 'view.zoomIn', 'view.zoomOut', 'window.nextTab', 'window.previousTab'])

/** Keys that mean something fixed in the window and cannot be given to a command. */
const RESERVED = [/^Esc$/, /^Ctrl\+[CVXA]$/, /^Ctrl\+G$/, /^Ctrl\+Alt\+\d$/, /^Alt\+[1-7]$/, /^Alt\+F4$/, /^Ctrl\+(PageUp|PageDown)$/, /^Shift\+F3$/, /^F12$/, /^Ctrl\+Shift\+I$/]

const defaults = new Map<string, string | undefined>()

/** The shortcut a command comes with. */
export function defaultShortcutOf(id: string): string | undefined {
  captureDefaults()
  return defaults.get(id)
}

function captureDefaults(): void {
  if (defaults.size > 0) return
  for (const command of allCommands()) defaults.set(command.id, command.shortcut)
}

/** True when the user may give this command other keys. */
export function isRebindable(id: string): boolean {
  captureDefaults()
  return !!defaults.get(id) && !LOCKED.has(id)
}

/** The combo of a key event, written like the registry's shortcuts ("Ctrl+Shift+S", "F3", "Ctrl+,"). */
export function comboOf(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return null
  let key = event.key === ' ' ? 'Space' : event.key === 'Escape' ? 'Esc' : event.key
  if (key.length === 1) key = key.toUpperCase()
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', key].filter(Boolean).join('+')
}

/** What is wrong with giving this command these keys, or null when they are fine. */
export function checkCombo(id: string, combo: string): string | null {
  const parts = combo.split('+')
  const hasModifier = parts.includes('Ctrl') || parts.includes('Alt')
  if (!hasModifier && !/^(Shift\+)?F([1-9]|1[0-2])$/.test(combo)) return 'Use Ctrl or Alt with a key, or a function key.'
  if (RESERVED.some((pattern) => pattern.test(combo))) return `${combo} is kept for something else in the window.`
  const other = allCommands().find((command) => command.id !== id && command.shortcut === combo)
  if (other) return `${combo} already does “${other.label.replace(/…$/, '')}”.`
  return null
}

/** Writes the overrides onto the registry. Call at start and whenever they change. */
export function applyShortcuts(overrides: Record<string, string> = useSettings.getState().settings.shortcuts): void {
  captureDefaults()
  for (const command of allCommands()) {
    const own = overrides[command.id]
    command.shortcut = own && isRebindable(command.id) ? own : defaults.get(command.id)
  }
}

/** Keeps the registry in step with the settings. Returns the unsubscribe. */
export function startShortcuts(): () => void {
  applyShortcuts()
  let last = useSettings.getState().settings.shortcuts
  return useSettings.subscribe((state) => {
    if (state.settings.shortcuts !== last) {
      last = state.settings.shortcuts
      applyShortcuts(last)
    }
  })
}

/** Saves a new combo for a command (or the default again, with null). Returns the reason it was refused, or null. */
export function rebind(id: string, combo: string | null): string | null {
  if (!isRebindable(id)) return 'These keys cannot be changed.'
  const next = { ...useSettings.getState().settings.shortcuts }
  if (combo === null || combo === defaultShortcutOf(id)) delete next[id]
  else {
    const problem = checkCombo(id, combo)
    if (problem) return problem
    next[id] = combo
  }
  useSettings.getState().set({ shortcuts: next })
  return null
}

/**
 * The key handler's first question. True when the event was a moved command's new keys (the command is run) or the
 * old keys of a command that has moved (nothing happens), so the handler should stop.
 */
export function handleRebound(event: KeyboardEvent): boolean {
  const overrides = useSettings.getState().settings.shortcuts
  const ids = Object.keys(overrides)
  if (ids.length === 0) return false
  const combo = comboOf(event)
  if (!combo) return false
  const target = ids.find((id) => overrides[id] === combo && getCommand(id))
  if (target) {
    event.preventDefault()
    runCommand(target)
    return true
  }
  const moved = ids.some((id) => defaults.get(id) === combo && overrides[id] !== combo)
  const taken = allCommands().some((command) => command.shortcut === combo)
  if (moved && !taken) {
    event.preventDefault()
    return true
  }
  return false
}
