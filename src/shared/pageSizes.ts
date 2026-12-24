// Standard paper sizes and the "custom size" choice, shared by the app and the main process.
// All sizes are in points (1/72 inch), portrait (width <= height).

export interface PageDimensions {
  width: number
  height: number
}

export interface PageSizePreset extends PageDimensions {
  id: string
  /** Name only, such as "A4"; `presetLabel` adds the measurements. */
  name: string
  group: string
  /** Which unit the label shows the size in. */
  unit: 'in' | 'mm'
}

const mm = (width: number, height: number): PageDimensions => ({ width: (width * 72) / 25.4, height: (height * 72) / 25.4 })
const inch = (width: number, height: number): PageDimensions => ({ width: width * 72, height: height * 72 })

const preset = (group: string, id: string, name: string, size: PageDimensions, unit: 'in' | 'mm'): PageSizePreset => ({ id, name, group, unit, ...size })

export const PAGE_SIZE_PRESETS: PageSizePreset[] = [
  preset('US', 'letter', 'US Letter', inch(8.5, 11), 'in'),
  preset('US', 'legal', 'US Legal', inch(8.5, 14), 'in'),
  preset('US', 'tabloid', 'Tabloid / Ledger', inch(11, 17), 'in'),
  preset('US', 'executive', 'Executive', inch(7.25, 10.5), 'in'),
  preset('US', 'statement', 'Statement (half letter)', inch(5.5, 8.5), 'in'),
  preset('US', 'junior-legal', 'Junior Legal', inch(5, 8), 'in'),
  preset('US', 'folio', 'Folio', inch(8.5, 13), 'in'),
  preset('US', 'ansi-c', 'ANSI C', inch(17, 22), 'in'),
  preset('US', 'ansi-d', 'ANSI D', inch(22, 34), 'in'),
  preset('US', 'ansi-e', 'ANSI E', inch(34, 44), 'in'),
  preset('US', 'arch-a', 'Arch A', inch(9, 12), 'in'),
  preset('US', 'arch-b', 'Arch B', inch(12, 18), 'in'),
  preset('US', 'arch-c', 'Arch C', inch(18, 24), 'in'),
  preset('US', 'arch-d', 'Arch D', inch(24, 36), 'in'),
  preset('US', 'arch-e', 'Arch E', inch(36, 48), 'in'),

  preset('ISO A', 'a0', 'A0', mm(841, 1189), 'mm'),
  preset('ISO A', 'a1', 'A1', mm(594, 841), 'mm'),
  preset('ISO A', 'a2', 'A2', mm(420, 594), 'mm'),
  preset('ISO A', 'a3', 'A3', mm(297, 420), 'mm'),
  preset('ISO A', 'a4', 'A4', mm(210, 297), 'mm'),
  preset('ISO A', 'a5', 'A5', mm(148, 210), 'mm'),
  preset('ISO A', 'a6', 'A6', mm(105, 148), 'mm'),
  preset('ISO A', 'a7', 'A7', mm(74, 105), 'mm'),
  preset('ISO A', 'a8', 'A8', mm(52, 74), 'mm'),

  preset('ISO B', 'b0', 'B0', mm(1000, 1414), 'mm'),
  preset('ISO B', 'b1', 'B1', mm(707, 1000), 'mm'),
  preset('ISO B', 'b2', 'B2', mm(500, 707), 'mm'),
  preset('ISO B', 'b3', 'B3', mm(353, 500), 'mm'),
  preset('ISO B', 'b4', 'B4', mm(250, 353), 'mm'),
  preset('ISO B', 'b5', 'B5', mm(176, 250), 'mm'),
  preset('ISO B', 'b6', 'B6', mm(125, 176), 'mm'),

  preset('Japanese B (JIS)', 'jis-b4', 'JIS B4', mm(257, 364), 'mm'),
  preset('Japanese B (JIS)', 'jis-b5', 'JIS B5', mm(182, 257), 'mm'),
  preset('Japanese B (JIS)', 'jis-b6', 'JIS B6', mm(128, 182), 'mm'),
  preset('Japanese B (JIS)', 'hagaki', 'Hagaki postcard', mm(100, 148), 'mm'),

  preset('Envelopes', 'env-c4', 'Envelope C4', mm(229, 324), 'mm'),
  preset('Envelopes', 'env-c5', 'Envelope C5', mm(162, 229), 'mm'),
  preset('Envelopes', 'env-c6', 'Envelope C6', mm(114, 162), 'mm'),
  preset('Envelopes', 'env-dl', 'Envelope DL', mm(110, 220), 'mm'),
  preset('Envelopes', 'env-10', 'Envelope No. 10', inch(4.125, 9.5), 'in'),

  preset('Photos and cards', 'photo-4x6', 'Photo 4 × 6', inch(4, 6), 'in'),
  preset('Photos and cards', 'photo-5x7', 'Photo 5 × 7', inch(5, 7), 'in'),
  preset('Photos and cards', 'photo-8x10', 'Photo 8 × 10', inch(8, 10), 'in'),
  preset('Photos and cards', 'index-3x5', 'Index card 3 × 5', inch(3, 5), 'in'),
]

export const PAGE_SIZE_GROUPS: string[] = [...new Set(PAGE_SIZE_PRESETS.map((entry) => entry.group))]

export const LETTER: PageDimensions = { width: 612, height: 792 }

export type CustomUnit = 'in' | 'mm' | 'cm' | 'pt'

export const CUSTOM_UNITS: { id: CustomUnit; label: string; points: number }[] = [
  { id: 'in', label: 'inches', points: 72 },
  { id: 'mm', label: 'millimeters', points: 72 / 25.4 },
  { id: 'cm', label: 'centimeters', points: 72 / 2.54 },
  { id: 'pt', label: 'points', points: 1 }
]

/** PDF viewers handle pages from about 1/24 inch up to 200 inches (14,400 points). */
export const MIN_PAGE_POINTS = 3
export const MAX_PAGE_POINTS = 14400

/** What the user picked in a page size menu. */
export interface PageSizeChoice {
  /** A preset id, `custom`, or `image` (where pictures set their own page size). */
  id: string
  landscape: boolean
  /** Typed text, so a half-typed number is not lost. */
  customWidth: string
  customHeight: string
  customUnit: CustomUnit
}

export const defaultPageSize = (id = 'letter'): PageSizeChoice => ({ id, landscape: false, customWidth: '8.5', customHeight: '11', customUnit: 'in' })

const unitPoints = (unit: CustomUnit): number => CUSTOM_UNITS.find((entry) => entry.id === unit)?.points ?? 72

const round = (value: number, places = 2): string => String(Number(value.toFixed(places)))

/** "A4 (210 × 297 mm)". */
export function presetLabel(entry: PageSizePreset): string {
  const factor = entry.unit === 'in' ? 72 : 72 / 25.4
  const places = entry.unit === 'in' ? 3 : 0
  return `${entry.name} (${round(entry.width / factor, places)} × ${round(entry.height / factor, places)} ${entry.unit})`
}

const parseNumber = (text: string): number => Number(text.trim().replace(',', '.'))

/** Why a custom size can't be used, or null if it can. */
export function customProblem(choice: PageSizeChoice): string | null {
  if (choice.id !== 'custom') return null
  const factor = unitPoints(choice.customUnit)
  for (const [label, text] of [['Width', choice.customWidth], ['Height', choice.customHeight]] as const) {
    const value = parseNumber(text)
    if (text.trim() === '' || !Number.isFinite(value)) return `${label} must be a number.`
    const points = value * factor
    if (points < MIN_PAGE_POINTS || points > MAX_PAGE_POINTS) {
      const low = round(MIN_PAGE_POINTS / factor)
      const high = round(MAX_PAGE_POINTS / factor)
      return `${label} must be between ${low} and ${high} ${choice.customUnit}.`
    }
  }
  return null
}

/** The page size in points, `'image'` when pictures decide, or null while a custom size is not valid. */
export function resolvePageSize(choice: PageSizeChoice): PageDimensions | 'image' | null {
  if (choice.id === 'image') return 'image'
  if (choice.id === 'custom') {
    if (customProblem(choice)) return null
    const factor = unitPoints(choice.customUnit)
    return { width: parseNumber(choice.customWidth) * factor, height: parseNumber(choice.customHeight) * factor }
  }
  const entry = PAGE_SIZE_PRESETS.find((candidate) => candidate.id === choice.id) ?? PAGE_SIZE_PRESETS[0]
  const portrait: PageDimensions = { width: entry.width, height: entry.height }
  return choice.landscape ? { width: portrait.height, height: portrait.width } : portrait
}

/** Same as `resolvePageSize` for places that only take a real size (never `image`); falls back to Letter. */
export function resolveFixedPageSize(choice: PageSizeChoice): PageDimensions {
  const size = resolvePageSize(choice)
  return size && size !== 'image' ? size : LETTER
}

/** Checks a size that crossed a process boundary; anything odd becomes Letter. */
export function sanitizePageDimensions(value: unknown): PageDimensions {
  const candidate = value as Partial<PageDimensions> | null | undefined
  const width = Number(candidate?.width)
  const height = Number(candidate?.height)
  const ok = (n: number): boolean => Number.isFinite(n) && n >= MIN_PAGE_POINTS && n <= MAX_PAGE_POINTS
  return ok(width) && ok(height) ? { width, height } : LETTER
}
