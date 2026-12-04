import type { Point } from '../domain/types'
import type { Vertex } from './roof'

export const GUTTER_RADIUS = 0.075
export const GUTTER_THICKNESS = 0.003
export const DOWNPIPE_RADIUS = 0.04
export const DOWNPIPE_SPACING = 6
export type DownpipeAnchor = { gutter: Vertex; wallTop: Vertex }

function nearest(point: Point, rings: Point[][]) {
  let best: Point = { x: point.x, z: point.z },
    distance = Infinity
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        dx = b.x - a.x,
        dz = b.z - a.z,
        length2 = dx * dx + dz * dz
      const t = length2
          ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / length2))
          : 0,
        candidate = { x: a.x + dx * t, z: a.z + dz * t },
        current = Math.hypot(point.x - candidate.x, point.z - candidate.z)
      if (current < distance) {
        best = candidate
        distance = current
      }
    }
  return { point: best, distance }
}

function outward(point: Point, supports: Point[][]) {
  const support = nearest(point, supports).point,
    dx = point.x - support.x,
    dz = point.z - support.z,
    length = Math.hypot(dx, dz)
  return length > 1e-7 ? { x: dx / length, z: dz / length } : { x: 0, z: 0 }
}

export function gutterEdge(
  [a, b]: [Vertex, Vertex],
  supports: Point[][],
  clearance = 0.02,
): [Vertex, Vertex] {
  const direction = outward({ x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2 }, supports),
    shift = (v: Vertex): Vertex => [
      v[0] + direction.x * (GUTTER_RADIUS + clearance),
      v[1] - 0.025,
      v[2] + direction.z * (GUTTER_RADIUS + clearance),
    ]
  return [shift(a), shift(b)]
}

/** Measured rainwater drops, each connected back to the real supporting wall. */
export function roofDownpipes(
  eaves: [Vertex, Vertex][],
  supports: Point[][],
  fasciaDepth: number,
  spacing = DOWNPIPE_SPACING,
  clearance = 0.02,
): DownpipeAnchor[] {
  const pipes: DownpipeAnchor[] = []
  for (const edge of eaves) {
    const [a, b] = edge
    if (Math.abs(a[1] - b[1]) > 1e-7) continue
    const length = Math.hypot(b[0] - a[0], b[2] - a[2])
    if (length < 1.2) continue
    const count = Math.max(1, Math.ceil(length / spacing))
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count,
        at: Vertex = [a[0] + (b[0] - a[0]) * t, a[1], a[2] + (b[2] - a[2]) * t]
      if (pipes.some((pipe) => Math.hypot(pipe.gutter[0] - at[0], pipe.gutter[2] - at[2]) < 1.2)) continue
      const [gutter] = gutterEdge([at, at], supports, clearance),
        support = nearest({ x: at[0], z: at[2] }, supports).point,
        direction = outward({ x: at[0], z: at[2] }, supports),
        wallTop: Vertex = [
          support.x + direction.x * 0.09,
          at[1] - fasciaDepth - 0.12,
          support.z + direction.z * 0.09,
        ]
      pipes.push({ gutter, wallTop })
    }
  }
  return pipes
}
