import type { BrandVariants } from '@fluentui/react-components'

function hexToHsl(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  const r = ((value >> 16) & 255) / 255
  const g = ((value >> 8) & 255) / 255
  const b = (value & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number): string => {
    const k = (n + h / 30) % 12
    const color = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))
    return Math.round(color * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

/** Fluent's default brand blue, used only for the instant before the main process reports the appearance. */
export const DEFAULT_ACCENT = '#0f6cbd'

/**
 * Folio orange, taken from the app icon: its page runs from red (about 355 degrees) to orange (about 28), so the
 * brand sits near the middle at 10 degrees, kept deep enough that white text on a button stays readable.
 */
export const FOLIO_ACCENT = '#e4441a'

/**
 * A 16-step brand ramp (10 darkest to 160 lightest) built around the Windows accent colour. Fluent uses
 * step 80 as the brand colour in light themes and 100 in dark ones, so the accent sits at 80 and the
 * steps above it get lighter.
 */
export function brandRamp(accent: string): BrandVariants {
  const [h, s, l] = hexToHsl(accent)
  // Keep the accent readable as a button fill: not too light, not too dark.
  const base = Math.min(0.5, Math.max(0.3, l))
  const lightness = [0.06, 0.11, 0.16, 0.21, 0.26, 0.31, 0.36, base, base + 0.06, base + 0.12, base + 0.19, 0.64, 0.73, 0.82, 0.9, 0.95]
  // Steps must rise; nudge any that the base pushed past their neighbour.
  for (let i = 8; i < lightness.length; i += 1) lightness[i] = Math.max(lightness[i], lightness[i - 1] + 0.012)
  const steps = lightness.map((value, i) => hslToHex(h, Math.min(1, s * (i > 11 ? 0.85 : 1)), Math.min(0.97, value)))
  const [a10, a20, a30, a40, a50, a60, a70, a80, a90, a100, a110, a120, a130, a140, a150, a160] = steps
  return { 10: a10, 20: a20, 30: a30, 40: a40, 50: a50, 60: a60, 70: a70, 80: a80, 90: a90, 100: a100, 110: a110, 120: a120, 130: a130, 140: a140, 150: a150, 160: a160 }
}

/** The version shown in About. Keep in step with package.json. */
export const APP_VERSION = '0.1.0'
