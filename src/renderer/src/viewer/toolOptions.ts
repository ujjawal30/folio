import type { ToolId } from './markupTools'

/** Which of a tool's style options apply to it, shared by the old mode toolbar and the palette's options strip. */
export const WIDTHS = [1, 1.5, 2, 3, 4, 6, 8, 12]
export const FONT_SIZES = [8, 10, 12, 14, 16, 18, 24, 32, 48]
export const SIZED_TOOLS: ToolId[] = ['pen', 'rectangle', 'ellipse', 'line', 'arrow', 'measure-distance', 'measure-perimeter', 'measure-area']
export const TEXT_TOOLS: ToolId[] = ['textbox', 'fs-text', 'fs-check', 'fs-cross', 'fs-date', 'fs-dot', 'fs-rect', 'fs-line', 'measure-distance', 'measure-perimeter', 'measure-area']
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
