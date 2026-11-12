import { create } from 'zustand'
import type { Position } from '@embedpdf/models'

/** Units a length can be shown on the page, in PDF points per unit. */
export const PAGE_UNITS = ['in', 'cm', 'mm', 'pt'] as const
export type PageUnit = (typeof PAGE_UNITS)[number]
const POINTS_PER: Record<PageUnit, number> = { in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pt: 1 }

export const WORLD_UNITS = ['mm', 'cm', 'm', 'km', 'in', 'ft', 'yd', 'mi'] as const
export type WorldUnit = (typeof WORLD_UNITS)[number]

/** "`pageValue` pageUnit on the page is `worldValue` worldUnit in real life." */
export interface MeasureScale {
  pageValue: number
  pageUnit: PageUnit
  worldValue: number
  worldUnit: WorldUnit
}

export const DEFAULT_SCALE: MeasureScale = { pageValue: 1, pageUnit: 'in', worldValue: 1, worldUnit: 'in' }

export type MeasureKind = 'distance' | 'perimeter' | 'area'

export const isValidScale = (scale: MeasureScale): boolean =>
  Number.isFinite(scale.pageValue) && Number.isFinite(scale.worldValue) && scale.pageValue > 0 && scale.worldValue > 0

/** Real-world length (in the scale's unit) of one PDF point on the page. */
export const lengthPerPoint = (scale: MeasureScale): number => scale.worldValue / (scale.pageValue * POINTS_PER[scale.pageUnit])

/** Length of a path through `points`, in PDF points; `closed` adds the edge back to the start. */
export function pathLength(points: Position[], closed = false): number {
  let total = 0
  for (let i = 1; i < points.length; i += 1) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  if (closed && points.length > 2) {
    const first = points[0]
    const last = points[points.length - 1]
    total += Math.hypot(first.x - last.x, first.y - last.y)
  }
  return total
}

/** Area of a simple polygon in square PDF points (shoelace formula). */
export function polygonArea(points: Position[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

/** A number written to a sensible number of decimals for its size. */
export function formatNumber(value: number): string {
  const digits = value >= 1000 ? 0 : value >= 100 ? 1 : 2
  return Number(value.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits })
}

export interface Reading {
  /** What the measurement is worth, in the scale's unit (squared for areas). */
  value: number
  /** The value with its unit, e.g. "12.5 ft" or "30.2 ft²". */
  text: string
  /** The same text with its kind in front, as saved in the annotation's contents. */
  contents: string
}

/** Measures a drawn shape: a line (two points), a closed outline or a filled area. */
export function readMeasurement(kind: MeasureKind, points: Position[], scale: MeasureScale): Reading {
  const k = lengthPerPoint(scale)
  const unit = scale.worldUnit
  if (kind === 'area') {
    const value = polygonArea(points) * k * k
    const outline = pathLength(points, true) * k
    const text = `${formatNumber(value)} ${unit}²`
    return { value, text, contents: `Area: ${text}; perimeter ${formatNumber(outline)} ${unit}` }
  }
  const value = pathLength(points, kind === 'perimeter') * k
  const text = `${formatNumber(value)} ${unit}`
  return { value, text, contents: `${kind === 'distance' ? 'Distance' : 'Perimeter'}: ${text}` }
}

const MEASUREMENT = /^(Distance|Perimeter|Area): /

/** True for shapes drawn by the Measure tool, which are recognised by what they say. */
export const isMeasurementText = (contents: string | undefined): boolean => MEASUREMENT.test(contents ?? '')

/** The scale a real-world length of `length` (in `unit`) gives to a line drawn `points` points long. */
export function calibratedScale(points: number, length: number, unit: WorldUnit): MeasureScale | null {
  if (!(points > 0) || !(length > 0)) return null
  return { pageValue: 1, pageUnit: 'in', worldValue: (length * 72) / points, worldUnit: unit }
}

const STORAGE_KEY = 'folio.measure-scale'

function loadScale(): MeasureScale {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<MeasureScale> | null
    const scale = { ...DEFAULT_SCALE, ...saved }
    return isValidScale(scale) && PAGE_UNITS.includes(scale.pageUnit) && WORLD_UNITS.includes(scale.worldUnit) ? scale : DEFAULT_SCALE
  } catch {
    return DEFAULT_SCALE
  }
}

interface MeasureStore {
  scale: MeasureScale
  /** A line the user drew to set the scale from, waiting for its real length. */
  calibration: { points: number } | null
  setScale(patch: Partial<MeasureScale>): void
  setCalibration(calibration: { points: number } | null): void
}

/** The scale new measurements use, remembered between runs. It is a setting of the app, not saved in the PDF. */
export const useMeasure = create<MeasureStore>((set, get) => ({
  scale: loadScale(),
  calibration: null,
  setScale: (patch) => {
    const scale = { ...get().scale, ...patch }
    set({ scale })
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(scale))
    } catch {
      // The scale still applies for this session.
    }
  },
  setCalibration: (calibration) => set({ calibration })
}))
