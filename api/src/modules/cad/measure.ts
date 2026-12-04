import type { CadPoint } from './types'

export type Extent = { minX: number; minY: number; maxX: number; maxY: number }

export const distance = (a: CadPoint, b: CadPoint) => Math.hypot(b.x - a.x, b.y - a.y)

export function polylineLength(points: CadPoint[]): number {
  let total = 0
  for (let index = 1; index < points.length; index++) total += distance(points[index - 1], points[index])
  return total
}

/** The signed area of a closed ring; a positive value means counter-clockwise. */
export function polygonArea(points: CadPoint[]): number {
  let total = 0
  for (let index = 0; index < points.length; index++) {
    const current = points[index],
      next = points[(index + 1) % points.length]
    total += current.x * next.y - next.x * current.y
  }
  return total / 2
}

export function extentOf(points: CadPoint[]): Extent | null {
  if (!points.length) return null
  const extent: Extent = {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  }
  for (const point of points) {
    extent.minX = Math.min(extent.minX, point.x)
    extent.minY = Math.min(extent.minY, point.y)
    extent.maxX = Math.max(extent.maxX, point.x)
    extent.maxY = Math.max(extent.maxY, point.y)
  }
  return extent
}

export const extentWidth = (extent: Extent) => extent.maxX - extent.minX
export const extentHeight = (extent: Extent) => extent.maxY - extent.minY

/** The point of a segment closest to a given point, with how far away it is. */
export function nearestOnSegment(point: CadPoint, from: CadPoint, to: CadPoint) {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    span = dx * dx + dy * dy
  if (!(span > 0)) return { point: from, distance: distance(point, from), t: 0 }
  const t = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / span))
  const at = { x: from.x + t * dx, y: from.y + t * dy }
  return { point: at, distance: distance(point, at), t }
}

/** True when two segments run in the same direction within a small angular tolerance. */
export function parallelTo(a: CadPoint, b: CadPoint, c: CadPoint, d: CadPoint, tolerance = 0.06): boolean {
  const first = Math.atan2(b.y - a.y, b.x - a.x),
    second = Math.atan2(d.y - c.y, d.x - c.x)
  let difference = Math.abs(first - second)
  if (difference > Math.PI) difference = Math.abs(difference - Math.PI * 2)
  return difference <= tolerance
}

/** The centre of a segment. */
export const midpoint = (a: CadPoint, b: CadPoint): CadPoint => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
})

/** Which side of a line a point falls on; the sign tells the two apart. */
export const crossProduct = (a: CadPoint, b: CadPoint, c: CadPoint) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

/** The circle through three points, which recovers an arc's centre and radius. */
function circleOf(a: CadPoint, b: CadPoint, c: CadPoint) {
  const squared = (p: CadPoint) => p.x * p.x + p.y * p.y
  const determinant = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
  if (Math.abs(determinant) < 1e-9) return null
  const centre = {
    x: (squared(a) * (b.y - c.y) + squared(b) * (c.y - a.y) + squared(c) * (a.y - b.y)) / determinant,
    y: (squared(a) * (c.x - b.x) + squared(b) * (a.x - c.x) + squared(c) * (b.x - a.x)) / determinant,
  }
  return { centre, radius: distance(centre, a) }
}

/** The circle that best fits a run of points, sampled from an arc. */
export function fittedCircle(points: CadPoint[]) {
  if (points.length < 3) return null
  const first = points[0],
    middle = points[Math.floor(points.length / 2)],
    last = points[points.length - 1]
  const circle = circleOf(first, middle, last)
  if (!circle) return null
  const error = points.reduce(
    (total, point) => total + Math.abs(distance(circle.centre, point) - circle.radius),
    0,
  )
  return { ...circle, error: error / points.length }
}
