import { create } from 'zustand'

/** The tools shown in Home's quick-actions card, by tool id. Kept in local storage like the other view choices. */
const KEY = 'folio.quick-actions'
export const DEFAULT_QUICK_ACTIONS = ['combine', 'comment', 'fill-sign']
export const MAX_QUICK_ACTIONS = 4

function load(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (Array.isArray(parsed) && parsed.every((id) => typeof id === 'string')) return parsed as string[]
  } catch {
    // Fall through to the defaults.
  }
  return DEFAULT_QUICK_ACTIONS
}

function save(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    // The choice just is not remembered.
  }
}

interface QuickActionStore {
  ids: string[]
  /** Adds the tool if it is not shown, removes it if it is. Returns false when the card is full. */
  toggle(id: string): boolean
  /** Moves a tool one place up (-1) or down (1) in the card. */
  move(id: string, step: -1 | 1): void
  reset(): void
}

export const useQuickActions = create<QuickActionStore>((set, get) => ({
  ids: load(),
  toggle: (id) => {
    const { ids } = get()
    if (ids.includes(id)) {
      const next = ids.filter((item) => item !== id)
      save(next)
      set({ ids: next })
      return true
    }
    if (ids.length >= MAX_QUICK_ACTIONS) return false
    const next = [...ids, id]
    save(next)
    set({ ids: next })
    return true
  },
  move: (id, step) => {
    const { ids } = get()
    const from = ids.indexOf(id)
    const to = from + step
    if (from < 0 || to < 0 || to >= ids.length) return
    const next = [...ids]
    ;[next[from], next[to]] = [next[to], next[from]]
    save(next)
    set({ ids: next })
  },
  reset: () => {
    save(DEFAULT_QUICK_ACTIONS)
    set({ ids: DEFAULT_QUICK_ACTIONS })
  }
}))
