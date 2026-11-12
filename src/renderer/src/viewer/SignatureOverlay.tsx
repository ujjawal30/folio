import type { SignatureReport } from '@shared/ipc'
import type { SignatureLook } from '../engine/types'

const FIELD_TINT = 'rgba(143, 179, 227, 0.28)'
const LABELS = { valid: 'Signature valid', invalid: 'Signature is invalid' } as const

export type SignatureVerdict = keyof typeof LABELS

/** What Acrobat repaints in a signed field for a signature: a green check when intact and trusted, a red cross when broken, otherwise the file's own "?" stays. */
export function verdictOf(report: SignatureReport): SignatureVerdict | null {
  if (report.status === 'invalid' || report.status === 'modified') return 'invalid'
  return report.status === 'valid' && report.trust.state === 'trusted' ? 'valid' : null
}

/** Whether a form field is the one a signature report or layout is about (by object number; the name only as a fallback, as a protected file's own names are scrambled). */
export function sameField(candidate: { fieldObjectId: number | null; fieldName: string }, field: { fieldObjectId?: number; name: string }): boolean {
  return (
    (candidate.fieldObjectId !== null && candidate.fieldObjectId === field.fieldObjectId) ||
    (candidate.fieldName !== '' && (field.name === candidate.fieldName || field.name.endsWith(`.${candidate.fieldName}`)))
  )
}

interface SignatureOverlayProps {
  look: SignatureLook
  verdict: SignatureVerdict
  /** The form-field tint (the "Highlight fields" switch). */
  highlight: boolean
  /** A size in pixels, for a picture made of it (printing); on screen it fills the field. */
  size?: { width: number; height: number }
}

/** Adobe draws a mark twice: a black copy this far (in the mark's 100 x 100 square) to the right and down, its shadow, then the coloured shape. */
const SHADOW = 2.6

/**
 * What Acrobat paints in a signed field once it has checked the signature: the signature's own text stays, the
 * "?" and "Signature Not Verified" that the file carries (they only say "not checked yet") give way to a green check
 * and "Signature valid", or a red cross and "Signature is invalid". It sits over the page's own drawing of the field
 * and hides it, so it redraws the text that stays as well.
 */
export function SignatureOverlay({ look, verdict, highlight, size }: SignatureOverlayProps): React.JSX.Element {
  const [x0, y0, x1, y1] = look.box
  const width = x1 - x0
  const height = y1 - y0
  // The file's numbers have y pointing up; the picture's point down.
  const flip = (y: number): number => y1 - y
  const { mark } = look
  // A point in the mark's own 100 x 100 square, in the field's units.
  const at = (px: number, py: number): string => `${(mark.x + (px * mark.width) / 100).toFixed(3)},${flip(mark.y + (py * mark.height) / 100).toFixed(3)}`
  const unit = Math.min(mark.width, mark.height) / 100
  const line = (points: [number, number][], dx = 0, dy = 0): string => points.map(([px, py]) => at(px + dx, py - dy)).join(' ')

  const strokes: [number, number][][] =
    verdict === 'valid'
      ? [
          [
            [10, 50],
            [36, 16],
            [92, 90]
          ]
        ]
      : [
          [
            [18, 18],
            [82, 82]
          ],
          [
            [18, 82],
            [82, 18]
          ]
        ]
  const thickness = (verdict === 'valid' ? 15 : 14) * unit
  const edge = 1.4 * unit
  const colour = verdict === 'valid' ? '#1faa3f' : '#d13438'

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${x0} 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      {...(size ? { width: size.width, height: size.height } : {})}
      style={size ? { display: 'block' } : { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none', display: 'block' }}
    >
      <rect x={x0} y={0} width={width} height={height} fill="#ffffff" />
      {highlight && <rect x={x0} y={0} width={width} height={height} fill={FIELD_TINT} />}
      {/* The layers keep Adobe's order: the mark first, the signature text over it, the status text last. */}
      <g fill="none" strokeLinecap="butt" strokeLinejoin="miter" strokeMiterlimit={10}>
        {strokes.map((points, index) => (
          <polyline key={`shadow${index}`} points={line(points, SHADOW, SHADOW)} stroke="#000000" strokeWidth={thickness + edge} />
        ))}
        {strokes.map((points, index) => (
          <polyline key={`edge${index}`} points={line(points)} stroke="#707070" strokeWidth={thickness + edge} />
        ))}
        {strokes.map((points, index) => (
          <polyline key={`fill${index}`} points={line(points)} stroke={colour} strokeWidth={thickness} />
        ))}
      </g>
      {look.lines.map((text, index) => (
        <text key={index} x={text.x} y={flip(text.y)} fontSize={text.size} fontFamily="Helvetica, Arial, sans-serif" fill="#000000">
          {text.text}
        </text>
      ))}
      <text x={look.label.x} y={flip(look.label.y)} fontSize={look.label.size} fontFamily="Helvetica, Arial, sans-serif" fill="#000000">
        {LABELS[verdict]}
      </text>
    </svg>
  )
}
