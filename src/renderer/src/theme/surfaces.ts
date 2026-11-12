import { tokens } from '@fluentui/react-components'

/**
 * The surface layers of the window, defined once. Each is a CSS colour, so it can be used in makeStyles.
 * They are solid Fluent neutrals, the same colours Windows 11 falls back to when Mica is off (the window
 * backdrop did not render reliably, and a transparent layer over it left a white strip in dark mode).
 *
 *   titleBar  the row with Menu, tabs and Create, and the strip behind it
 *   command   the command bar under it, the active tab, and page headers such as "All tools"
 *   panel     left tool panels, right panels and the rail
 *   canvas    the area behind the pages and behind landing pages
 *   card      tiles and cards that sit on the canvas
 */
export const surfaces = {
  titleBar: tokens.colorNeutralBackground3,
  command: tokens.colorNeutralBackground1,
  panel: tokens.colorNeutralBackground1,
  canvas: tokens.colorNeutralBackground2,
  card: tokens.colorNeutralBackground1,
  stroke: tokens.colorNeutralStroke2,
  activeTab: tokens.colorNeutralBackground1,
  hover: tokens.colorSubtleBackgroundHover,
  pressed: tokens.colorSubtleBackgroundPressed,
  selected: tokens.colorSubtleBackgroundSelected
} as const

/** Heights and widths of the shell, in CSS pixels (measured from the Acrobat screens at 100% scale, then tuned). */
export const layout = {
  titleBarHeight: 36,
  commandBarHeight: 44,
  leftPanelWidth: 288,
  rightPanelWidth: 320,
  railWidth: 48
} as const
