import type { Point, Wall } from '../../domain/types'
import { wallLength } from '../math'
import type { Solid } from '../walls'
import { crossCaps, endCap, freeCap } from './caps'
import type { WallJoin, WallSpan } from './types'

/** The wall's full length, split only where a higher-priority wall crosses it. */
export function wallSpans(wall: Wall, join?: WallJoin, thickness = wall.thickness): WallSpan[] {
  const length = wallLength(wall)
  if (!join || wall.curve)
    return [
      {
        start: 0,
        end: length,
        startCap: freeCap(wall, 0, thickness),
        endCap: freeCap(wall, length, thickness),
      },
    ]
  let start = 0,
    startCap = endCap(wall, 'start', join.start, thickness)
  const endConnection = endCap(wall, 'end', join.end, thickness),
    spans: WallSpan[] = []
  for (const cross of join.crosses) {
    if (cross.offset <= start + 0.001 || cross.offset >= length - 0.001) continue
    const caps = crossCaps(wall, cross, thickness)
    spans.push({ start, end: cross.offset, startCap, endCap: caps.before })
    start = cross.offset
    startCap = caps.after
  }
  spans.push({ start, end: length, startCap, endCap: endConnection })
  return spans
}

/** Clip one opening-aware solid to the junction spans it crosses. */
export function solidSpans(
  wall: Wall,
  solid: Solid,
  join?: WallJoin,
  thickness = wall.thickness,
): WallSpan[] {
  const result: WallSpan[] = []
  for (const span of wallSpans(wall, join, thickness)) {
    const start = Math.max(span.start, solid.start),
      end = Math.min(span.end, solid.end)
    if (end - start <= 0.001) continue
    result.push({
      start,
      end,
      startCap: start === span.start ? span.startCap : freeCap(wall, start, thickness),
      endCap: end === span.end ? span.endCap : freeCap(wall, end, thickness),
    })
  }
  return result
}

export const spanPolygon = (span: WallSpan): Point[] => [
  span.startCap.left,
  span.endCap.left,
  span.endCap.right,
  span.startCap.right,
]

export function polygonArea(polygon: Point[]) {
  let area = 0
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length]
    area += a.x * b.z - b.x * a.z
  }
  return area / 2
}

/** Remove numerical duplicates and reject a cap that collapsed to a line. */
export function validPolygon(polygon: Point[]) {
  if (polygon.length < 3 || polygon.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.z)))
    return false
  const clean = polygon.filter(
    (point, index) =>
      index === 0 || Math.hypot(point.x - polygon[index - 1].x, point.z - polygon[index - 1].z) > 1e-6,
  )
  return clean.length >= 3 && Math.abs(polygonArea(clean)) > 1e-7
}
