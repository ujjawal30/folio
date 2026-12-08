import { create } from 'zustand'

export type ToolMode = 'view' | 'comment' | 'fillsign' | 'redact' | 'edit' | 'sign' | 'form' | 'measure'

export type ToolId =
  | 'select'
  | 'highlight'
  | 'underline'
  | 'strikeout'
  | 'squiggly'
  | 'note'
  | 'textbox'
  | 'pen'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'stamp'
  | 'fs-text'
  | 'fs-check'
  | 'fs-cross'
  | 'fs-date'
  | 'fs-signature'
  | 'fs-initials'
  | 'fs-dot'
  | 'fs-rect'
  | 'fs-line'
  | 'redact-text'
  | 'redact-area'
  | 'sign-area'
  | 'edit-text'
  | 'edit-add-text'
  | 'form-text'
  | 'form-check'
  | 'form-radio'
  | 'form-combo'
  | 'form-list'
  | 'form-signature'
  | 'form-button'
  | 'form-date'
  | 'form-image'
  | 'measure-distance'
  | 'measure-perimeter'
  | 'measure-area'
  | 'measure-calibrate'

/** Tools that mark up the text the user has selected. */
export const TEXT_MARKUP_TOOLS: ToolId[] = ['highlight', 'underline', 'strikeout', 'squiggly']
/** Tools that are drawn by dragging on the page. */
export const DRAG_TOOLS: ToolId[] = [
  'rectangle',
  'ellipse',
  'line',
  'arrow',
  'textbox',
  'redact-area',
  'sign-area',
  'form-text',
  'form-check',
  'form-radio',
  'form-combo',
  'form-list',
  'form-signature',
  'form-button',
  'form-date',
  'form-image',
  'measure-distance',
  'measure-calibrate'
]
/** Tools drawn by clicking each corner, finished with a double-click or Enter. */
export const POLY_TOOLS: ToolId[] = ['measure-perimeter', 'measure-area']
/** Tools that place something with a single click. */
export const CLICK_TOOLS: ToolId[] = ['note', 'stamp', 'fs-text', 'fs-check', 'fs-cross', 'fs-date', 'fs-signature', 'fs-initials', 'fs-dot', 'fs-rect', 'fs-line']

export const isTextMarkupTool = (tool: ToolId): boolean => TEXT_MARKUP_TOOLS.includes(tool)
export const needsPageSurface = (tool: ToolId): boolean =>
  tool === 'pen' || DRAG_TOOLS.includes(tool) || POLY_TOOLS.includes(tool) || CLICK_TOOLS.includes(tool)

export interface ToolStyle {
  color: string
  /** Stroke width in points. */
  width: number
  opacity: number
  /** Font size in points, for text tools. */
  fontSize: number
}

export const PALETTE = [
  '#FFD400',
  '#FF8C00',
  '#E81123',
  '#E3008C',
  '#8764B8',
  '#0078D4',
  '#107C10',
  '#000000'
]

const base: ToolStyle = { color: '#E81123', width: 2, opacity: 1, fontSize: 14 }
const measureStyle: ToolStyle = { color: '#0078D4', width: 1.5, opacity: 1, fontSize: 12 }

export const DEFAULT_STYLES: Record<ToolId, ToolStyle> = {
  select: base,
  highlight: { ...base, color: '#FFD400', opacity: 0.5 },
  underline: { ...base, color: '#E81123', width: 1 },
  strikeout: { ...base, color: '#E81123', width: 1 },
  squiggly: { ...base, color: '#107C10', width: 1 },
  note: { ...base, color: '#FFD400' },
  textbox: { ...base, color: '#000000', fontSize: 14 },
  pen: { ...base, color: '#0078D4', width: 3 },
  rectangle: base,
  ellipse: base,
  line: base,
  arrow: base,
  stamp: base,
  'fs-text': { ...base, color: '#000000', fontSize: 12 },
  'fs-check': { ...base, color: '#000000', fontSize: 14 },
  'fs-cross': { ...base, color: '#000000', fontSize: 14 },
  'fs-date': { ...base, color: '#000000', fontSize: 12 },
  'fs-signature': { ...base, color: '#000000' },
  'fs-initials': { ...base, color: '#000000' },
  'fs-dot': { ...base, color: '#000000', fontSize: 12 },
  'fs-rect': { ...base, color: '#000000', fontSize: 14, width: 1.5 },
  'fs-line': { ...base, color: '#000000', fontSize: 14, width: 1.5 },
  'redact-text': base,
  'redact-area': base,
  'sign-area': base,
  'edit-text': base,
  'edit-add-text': base,
  'form-text': base,
  'form-check': base,
  'form-radio': base,
  'form-combo': base,
  'form-list': base,
  'form-signature': base,
  'form-button': base,
  'form-date': base,
  'form-image': base,
  'measure-distance': measureStyle,
  'measure-perimeter': measureStyle,
  'measure-area': measureStyle,
  'measure-calibrate': measureStyle
}

const STORAGE_KEY = 'folio.tool-styles'

function loadStyles(): Record<ToolId, ToolStyle> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Record<ToolId, Partial<ToolStyle>>>
    const merged = { ...DEFAULT_STYLES }
    for (const tool of Object.keys(DEFAULT_STYLES) as ToolId[]) {
      merged[tool] = { ...DEFAULT_STYLES[tool], ...saved[tool] }
    }
    return merged
  } catch {
    return { ...DEFAULT_STYLES }
  }
}

interface ToolStyleStore {
  styles: Record<ToolId, ToolStyle>
  setStyle(tool: ToolId, patch: Partial<ToolStyle>): void
}

/** The colour, width and size each tool uses for new annotations, remembered between runs. */
export const useToolStyles = create<ToolStyleStore>((set, get) => ({
  styles: loadStyles(),
  setStyle: (tool, patch) => {
    const styles = { ...get().styles, [tool]: { ...get().styles[tool], ...patch } }
    set({ styles })
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(styles))
    } catch {
      // The styles still apply for this session.
    }
  }
}))

/** How redaction marks will look once applied. */
export interface RedactSettings {
  /** Fill painted over the removed content. */
  fill: string
  /** Text shown on the fill, such as [REDACTED]. Empty for none. */
  overlayText: string
}

export const REDACT_FILLS = ['#000000', '#FFFFFF', '#7A7574', '#E81123']

const REDACT_KEY = 'folio.redact-settings'

function loadRedactSettings(): RedactSettings {
  const defaults: RedactSettings = { fill: '#000000', overlayText: '' }
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(REDACT_KEY) ?? '{}') as Partial<RedactSettings>) }
  } catch {
    return defaults
  }
}

export const useRedactSettings = create<{ settings: RedactSettings; set(patch: Partial<RedactSettings>): void }>(
  (set, get) => ({
    settings: loadRedactSettings(),
    set: (patch) => {
      const settings = { ...get().settings, ...patch }
      set({ settings })
      try {
        localStorage.setItem(REDACT_KEY, JSON.stringify(settings))
      } catch {
        // The settings still apply for this session.
      }
    }
  })
)

export const STAMPS = ['APPROVED', 'DRAFT', 'CONFIDENTIAL', 'COMPLETED', 'FOR COMMENT', 'VOID'] as const
export type StampName = (typeof STAMPS)[number]

/** The colour a stamp is drawn in: green for the good ones, blue for a request, red for the rest. */
export function stampColour(name: string): string {
  return name === 'APPROVED' || name === 'COMPLETED' ? '#107C10' : name === 'FOR COMMENT' ? '#0F6CBD' : '#C50F1F'
}

/** The stamp the Stamp tool places next. */
export const useStampChoice = create<{ stamp: StampName; setStamp(stamp: StampName): void }>((set) => ({
  stamp: 'APPROVED',
  setStamp: (stamp) => set({ stamp })
}))
