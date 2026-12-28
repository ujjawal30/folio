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
  // Roles for the window: the title and workbench bars, the Navigator and Inspector docks,
  // the status bar, and the reading surface behind the pages (one step darker than `canvas`, so white pages read).
  chrome: tokens.colorNeutralBackground1,
  sidebar: tokens.colorNeutralBackground1,
  inspector: tokens.colorNeutralBackground1,
  statusBar: tokens.colorNeutralBackground3,
  reading: tokens.colorNeutralBackground5,
  // Banners: a tinted fill and the colour of its icon and edge, by intent.
  // Neutral rather than accent-tinted so info notices stay calm even with a warm Windows accent.
  bannerInfo: tokens.colorNeutralBackground3,
  bannerInfoEdge: tokens.colorBrandForeground1,
  bannerSuccess: tokens.colorStatusSuccessBackground1,
  bannerSuccessEdge: tokens.colorStatusSuccessForeground1,
  bannerWarning: tokens.colorStatusWarningBackground1,
  bannerWarningEdge: tokens.colorStatusWarningForeground1,
  bannerDanger: tokens.colorStatusDangerBackground1,
  bannerDangerEdge: tokens.colorStatusDangerForeground1,
  stroke: tokens.colorNeutralStroke2,
  activeTab: tokens.colorNeutralBackground1,
  hover: tokens.colorSubtleBackgroundHover,
  pressed: tokens.colorSubtleBackgroundPressed,
  selected: tokens.colorSubtleBackgroundSelected
} as const

/**
 * Semantic accent design tokens, backed by Fluent's active brand ramp (`tokens.colorBrand*`).
 * `FluentProvider` rebuilds that ramp whenever light/dark mode, `accentSource` ('folio' | 'system'),
 * or the Windows personalization accent changes.
 */
export const accent = {
  fill: tokens.colorBrandBackground,
  fillHover: tokens.colorBrandBackgroundHover,
  fillPressed: tokens.colorBrandBackgroundPressed,
  foreground: tokens.colorBrandForeground1,
  foregroundLink: tokens.colorBrandForegroundLink,
  onFill: tokens.colorNeutralForegroundOnBrand,
  stroke: tokens.colorBrandStroke1,
  tint: tokens.colorBrandBackground2,
  focusRing: 'color-mix(in srgb, var(--colorBrandStroke1) 35%, transparent)',
  selectionBg: 'color-mix(in srgb, var(--colorBrandBackground) 32%, transparent)',
  // Paper-safe mixes against white so overlays on PDF pages stay legible in both light and dark modes.
  fieldBg: 'color-mix(in srgb, var(--colorBrandBackground) 14%, #ffffff)',
  fieldBorder: 'color-mix(in srgb, var(--colorBrandBackground) 44%, #ffffff)',
  fieldToggle: 'color-mix(in srgb, var(--colorBrandBackground) 22%, transparent)',
  fieldToggleHover: 'color-mix(in srgb, var(--colorBrandBackground) 38%, transparent)'
} as const

/** Heights and widths of the shell, in CSS pixels (measured from the Acrobat screens at 100% scale, then tuned). */
export const layout = {
  titleBarHeight: 36,
  commandBarHeight: 44,
  leftPanelWidth: 288,
  rightPanelWidth: 320,
  railWidth: 48
} as const
