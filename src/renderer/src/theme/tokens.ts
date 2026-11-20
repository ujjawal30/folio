import { create } from 'zustand'
import { tokens } from '@fluentui/react-components'

/**
 * Folio's design tokens, on top of Fluent's. Surfaces (colour roles) are in `surfaces.ts`; this file holds the
 * rest: shape, elevation, motion and density. Density and motion are CSS custom properties (defined in
 * `styles.css`), so one switch on the document element changes every component that reads them.
 */

/** Corner radii: controls, cards and panels, hero cards, and fully round chips and icon tiles. */
export const radius = {
  control: '8px',
  card: '12px',
  hero: '16px',
  pill: '999px'
} as const

/** Three elevations and no more: a resting card, something raised (hover, popovers), and dialogs. */
export const elevation = {
  card: tokens.shadow2,
  raised: tokens.shadow8,
  dialog: tokens.shadow16
} as const

/** Durations follow `prefers-reduced-motion`: they all become 0 for people who ask for less motion. */
export const motion = {
  fast: 'var(--folio-motion-fast)',
  normal: 'var(--folio-motion-normal)',
  slow: 'var(--folio-motion-slow)',
  curve: tokens.curveEasyEase
} as const

/** Sizes that change with the density setting. */
export const density = {
  /** Height of a button, input or toolbar item. */
  control: 'var(--folio-control-height)',
  /** Height of a list row. */
  row: 'var(--folio-row-height)',
  /** Padding inside panels and cards. */
  pad: 'var(--folio-pad)'
} as const

export type Density = 'comfortable' | 'compact'

const KEY = 'folio.density'

function loadDensity(): Density {
  try {
    return localStorage.getItem(KEY) === 'compact' ? 'compact' : 'comfortable'
  } catch {
    return 'comfortable'
  }
}

/** Puts the density on the document element, where `styles.css` reads it. */
function applyDensity(value: Density): void {
  document.documentElement.dataset.density = value
}

interface DensityStore {
  density: Density
  set(density: Density): void
}

export const useDensity = create<DensityStore>((set) => ({
  density: loadDensity(),
  set: (value) => {
    applyDensity(value)
    try {
      localStorage.setItem(KEY, value)
    } catch {
      // The choice still applies for this session.
    }
    set({ density: value })
  }
}))

/** Call once at start-up so the saved density is in force before the first paint. */
export function initDensity(): void {
  applyDensity(useDensity.getState().density)
}
