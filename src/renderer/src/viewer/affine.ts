// Small affine maps on the page, in displayed points from the top-left (y points down). A matrix is [a, b, c, d, e, f]:
//   x' = a·x + c·y + e,   y' = b·x + d·y + f

export type Matrix = [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** `outer` after `inner`: a point goes through `inner` first. */
export function compose(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer
  const [p, q, r, s, t, u] = inner
  return [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f]
}

export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y]
export const scale = (sx: number, sy: number): Matrix => [sx, 0, 0, sy, 0, 0]
/** Turns clockwise on the screen by `degrees`. */
export function rotate(degrees: number): Matrix {
  const radians = (degrees * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return [cos, sin, -sin, cos, 0, 0]
}

export const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** A box, and how far it is turned (clockwise degrees about its middle). */
export interface Frame extends Box {
  angle?: number
}

/** The box that holds a box after a map. */
export function boundsAfter(box: Box, m: Matrix): Box {
  const corners = [apply(m, box.x, box.y), apply(m, box.x + box.width, box.y), apply(m, box.x, box.y + box.height), apply(m, box.x + box.width, box.y + box.height)]
  const xs = corners.map((corner) => corner[0])
  const ys = corners.map((corner) => corner[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

/** The map that takes what fills one frame onto another: out of its turn, scaled, into the new turn and place. */
export function frameTransform(from: Frame, to: Frame): Matrix {
  const fromAngle = from.angle ?? 0
  const toAngle = to.angle ?? 0
  const sx = from.width > 1e-6 ? to.width / from.width : 1
  const sy = from.height > 1e-6 ? to.height / from.height : 1
  let m = translate(-(from.x + from.width / 2), -(from.y + from.height / 2))
  if (fromAngle !== 0) m = compose(rotate(-fromAngle), m)
  m = compose(scale(sx, sy), m)
  if (toAngle !== 0) m = compose(rotate(toAngle), m)
  return compose(translate(to.x + to.width / 2, to.y + to.height / 2), m)
}

/** The frame's four corners on the page (turned about its middle). */
export function corners(frame: Frame): [number, number][] {
  const cx = frame.x + frame.width / 2
  const cy = frame.y + frame.height / 2
  const m = compose(translate(cx, cy), compose(rotate(frame.angle ?? 0), translate(-cx, -cy)))
  return [apply(m, frame.x, frame.y), apply(m, frame.x + frame.width, frame.y), apply(m, frame.x + frame.width, frame.y + frame.height), apply(m, frame.x, frame.y + frame.height)]
}
