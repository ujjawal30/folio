import { ArrowRotateClockwise16Regular } from '@fluentui/react-icons'

/** Invisible pointer hit target shared by every resize handle (the visible dot or pill is drawn smaller inside it). */
export const HIT_SIZE = 26

/** Legacy visual reference size kept for callers that offset relative to a handle's centre. */
export const HANDLE_SIZE = HIT_SIZE

/** Size and clearance of the detached floating rotate button. */
export const ROTATE_SIZE = 24
export const ROTATE_GAP = 18

export type HandleVariant = 'corner' | 'edge-x' | 'edge-y' | 'node'

/** Where a handle sits on a box: `x` and `y` are 0 to 1 across it. Use as the handle's `left` and `top`. */
export const handleAt = (x: number, y: number): { left: string; top: string } => ({
  left: `calc(${x * 100}% - ${HIT_SIZE / 2}px)`,
  top: `calc(${y * 100}% - ${HIT_SIZE / 2}px)`
})

/** Pixel coordinates that centre a handle hit target on `(x, y)`. */
export const handleCenter = (x: number, y: number): { left: number; top: number } => ({
  left: x - HIT_SIZE / 2,
  top: y - HIT_SIZE / 2
})

/** Maps a box grip name to its visual handle shape. */
export function handleVariant(grip: string): HandleVariant {
  if (grip === 'e' || grip === 'w' || grip === 'east' || grip === 'west') return 'edge-x'
  if (grip === 'n' || grip === 's') return 'edge-y'
  return 'corner'
}

const BASE_ANGLES: Record<string, number> = {
  e: 0,
  east: 0,
  se: 45,
  s: 90,
  sw: 135,
  w: 180,
  west: 180,
  nw: 225,
  n: 270,
  ne: 315
}

const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'] as const

/** Returns a CSS resize cursor oriented to match a box rotated by `angleDeg` degrees clockwise. */
export function rotatedResizeCursor(grip: string, angleDeg = 0): string {
  const base = BASE_ANGLES[grip]
  if (base === undefined) return 'default'
  const total = (((base + angleDeg) % 180) + 180) % 180
  const bucket = Math.round(total / 45) % 4
  return RESIZE_CURSORS[bucket]
}

export interface GripDisplay {
  visible: boolean
  compact: boolean
}

/** Whether a selection outline should use the tighter 4px corner radius instead of 6px. */
export const isCompactFrame = (widthPx: number, heightPx: number): boolean => widthPx < 44 || heightPx < 44

/**
 * Decides which handles to show and whether to compact them for the rendered pixel size,
 * so short or narrow boxes never collapse into a row of colliding dots.
 */
export function gripDisplay(grip: string, widthPx: number, heightPx: number, opts?: { text?: boolean }): GripDisplay {
  const text = !!opts?.text
  const compactCorner = isCompactFrame(widthPx, heightPx)
  if (grip === 'e' || grip === 'w' || grip === 'east' || grip === 'west') {
    if (text) return { visible: heightPx >= 28, compact: heightPx < 52 }
    return { visible: heightPx >= 56, compact: heightPx < 72 }
  }
  if (grip === 'n' || grip === 's') {
    if (text) return { visible: widthPx >= 110 ? heightPx >= 32 : widthPx >= 92 && heightPx >= 48, compact: widthPx < 120 || heightPx < 48 }
    return { visible: widthPx >= 76, compact: widthPx < 96 }
  }
  return { visible: true, compact: compactCorner }
}

/**
 * Whether the detached rotate button should flip above the box because there is not enough
 * room below its bottom edge on the page.
 */
export function rotatePlacement(pageBottomY: number, pageHeight: number, scale: number): 'bottom' | 'top' {
  const neededPts = (ROTATE_SIZE + ROTATE_GAP + 8) / Math.max(scale, 0.01)
  return pageHeight - pageBottomY < neededPts ? 'top' : 'bottom'
}

/** Formats a signed rotation angle with a proper minus sign. */
export function formatAngle(angle: number): string {
  const rounded = Math.round(angle)
  const normalized = rounded === 0 ? 0 : rounded
  return normalized < 0 ? `−${Math.abs(normalized)}°` : `${normalized}°`
}

/** The unified selection handle: delicate dot or slim pill inside a generous invisible hit area. */
export function Handle({
  cursor,
  variant,
  compact,
  dragging,
  round,
  className,
  style,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  cursor: string
  variant?: HandleVariant
  compact?: boolean
  dragging?: boolean
  round?: boolean
  'data-text-editor'?: boolean | string
  'data-image-box'?: boolean | string
}): React.JSX.Element {
  const resolved: HandleVariant = variant ?? (round ? 'node' : 'corner')
  const classes = ['folio-sel-handle', `folio-sel-handle--${resolved}`, compact ? 'folio-sel-handle--compact' : '', className ?? '']
    .filter(Boolean)
    .join(' ')
  return (
    <div
      {...rest}
      className={classes}
      data-dragging={dragging ? 'true' : undefined}
      style={{
        cursor,
        ...style
      }}
    />
  )
}

/** Detached floating circular rotate button with an upright curved-arrow icon and live angle badge. */
export function RotateHandle({
  placement = 'bottom',
  angle = 0,
  dragging,
  style,
  title = 'Drag to rotate. Hold Shift to snap to 15°.',
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  placement?: 'bottom' | 'top'
  angle?: number
  dragging?: boolean
  'data-text-editor'?: boolean | string
  'data-image-box'?: boolean | string
  'data-rotate'?: boolean | string
}): React.JSX.Element {
  const snapped = Math.round(angle) % 15 === 0
  const positionStyle: React.CSSProperties =
    placement === 'top'
      ? { left: '50%', top: -(ROTATE_GAP + ROTATE_SIZE), marginLeft: -ROTATE_SIZE / 2 }
      : { left: '50%', top: `calc(100% + ${ROTATE_GAP}px)`, marginLeft: -ROTATE_SIZE / 2 }
  const upright: React.CSSProperties | undefined = angle !== 0 ? { transform: `rotate(${-angle}deg)` } : undefined

  return (
    <div
      {...rest}
      className="folio-sel-rotate"
      data-dragging={dragging ? 'true' : undefined}
      title={title}
      style={{
        cursor: dragging ? 'grabbing' : 'grab',
        ...positionStyle,
        ...style
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', width: 16, height: 16, ...upright }}>
        <ArrowRotateClockwise16Regular style={{ width: 16, height: 16 }} />
      </span>
      {dragging && (
        <span
          className={`folio-sel-angle-badge${snapped ? ' folio-sel-angle-badge--snapped' : ''}`}
          style={{
            left: '50%',
            ...(placement === 'top' ? { bottom: ROTATE_SIZE + 8 } : { top: ROTATE_SIZE + 8 }),
            transform: `translateX(-50%)${angle !== 0 ? ` rotate(${-angle}deg)` : ''}`
          }}
        >
          {formatAngle(angle)}
        </span>
      )}
    </div>
  )
}
