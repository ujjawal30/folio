import { LINE_WIDTHS, TEXT_SIZES } from '../ui/Properties'
import type { ToolId } from './markupTools'

/** Which of a tool's style options apply to it, shared by the old mode toolbar and the palette's options strip. */
export const WIDTHS = LINE_WIDTHS
export const FONT_SIZES = TEXT_SIZES
export const SIZED_TOOLS: ToolId[] = ['pen', 'rectangle', 'ellipse', 'line', 'arrow', 'measure-distance', 'measure-perimeter', 'measure-area']
export const TEXT_TOOLS: ToolId[] = ['textbox', 'fs-text', 'fs-check', 'fs-cross', 'fs-date', 'fs-dot', 'fs-rect', 'fs-line', 'measure-distance', 'measure-perimeter', 'measure-area']
/** Tools whose ink can be made see-through. */
export const OPACITY_TOOLS: ToolId[] = ['highlight', 'pen', 'rectangle', 'ellipse', 'line', 'arrow']
/** The tools that mark content for redaction (their fill and overlay text are settings of the redaction, not of the tool). */
export const REDACT_TOOLS: ToolId[] = ['redact-text', 'redact-area']

export const COLOR_TOOLS: ToolId[] = [
  'highlight',
  'underline',
  'strikeout',
  'squiggly',
  'note',
  'textbox',
  'pen',
  'rectangle',
  'ellipse',
  'line',
  'arrow',
  'fs-text',
  'fs-check',
  'fs-cross',
  'fs-date',
  'fs-dot',
  'fs-rect',
  'fs-line',
  'measure-distance',
  'measure-perimeter',
  'measure-area'
]

export type PropKind = 'color' | 'opacity' | 'width' | 'textSize' | 'stamp' | 'fill' | 'overlay'

/**
 * What a tool lets you set, from the lists above. This is the one table the quick strip and the Inspector draw from, so a tool
 * has the same properties wherever they are shown.
 */
export function propsOf(tool: ToolId): PropKind[] {
  const kinds: PropKind[] = []
  if (COLOR_TOOLS.includes(tool)) kinds.push('color')
  if (OPACITY_TOOLS.includes(tool)) kinds.push('opacity')
  if (SIZED_TOOLS.includes(tool)) kinds.push('width')
  if (TEXT_TOOLS.includes(tool)) kinds.push('textSize')
  if (tool === 'stamp') kinds.push('stamp')
  if (REDACT_TOOLS.includes(tool)) kinds.push('fill', 'overlay')
  return kinds
}
