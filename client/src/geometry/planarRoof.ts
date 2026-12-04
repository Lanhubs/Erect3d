import type { Point } from '../domain/types'
import type { RoofFace, Vertex } from './roof'

export type RoofPlane = {
  id: string
  group: string
  polygon: Point[]
  c: number
  gx: number
  gz: number
}
type Piece = { plane: RoofPlane; polygon: Point[] }
type Owner = { plane: RoofPlane; inward: Point }
type Edge = { a: Vertex; b: Vertex; owners: Map<string, Owner> }

const EPS = 1e-8
const area = (ring: Point[]) =>
  ring.reduce((sum, a, i) => {
    const b = ring[(i + 1) % ring.length]
    return sum + a.x * b.z - b.x * a.z
  }, 0) / 2
export const planeHeight = (plane: RoofPlane, x: number, z: number) => plane.c + plane.gx * x + plane.gz * z

function clean(ring: Point[]) {
  const result: Point[] = []
  for (const point of ring) {
    const previous = result[result.length - 1]
    if (!previous || Math.hypot(point.x - previous.x, point.z - previous.z) > EPS) result.push(point)
  }
  if (result.length > 2) {
    const first = result[0],
      last = result[result.length - 1]
    if (Math.hypot(first.x - last.x, first.z - last.z) <= EPS) result.pop()
  }
  return area(result) < 0 ? result.reverse() : result
}

/** Clip a convex plan polygon by a*x + b*z + c >= 0. */
function clipLinear(ring: Point[], a: number, b: number, c: number): Point[] {
  const output: Point[] = []
  for (let i = 0; i < ring.length; i++) {
    const current = ring[i],
      previous = ring[(i + ring.length - 1) % ring.length]
    const cv = a * current.x + b * current.z + c,
      pv = a * previous.x + b * previous.z + c
    if (cv >= -EPS !== pv >= -EPS) {
      const t = pv / (pv - cv)
      output.push({
        x: previous.x + (current.x - previous.x) * t,
        z: previous.z + (current.z - previous.z) * t,
      })
    }
    if (cv >= -EPS) output.push(current)
  }
  return clean(output)
}

/** Partition subject minus convex clip into disjoint convex pieces. */
function subtractConvex(subject: Point[], clip: Point[]) {
  const pieces: Point[][] = []
  let rest = subject
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length],
      dx = b.x - a.x,
      dz = b.z - a.z
    const inside = { a: -dz, b: dx, c: dz * a.x - dx * a.z }
    const outside = clipLinear(rest, -inside.a, -inside.b, -inside.c)
    if (outside.length >= 3 && Math.abs(area(outside)) > EPS) pieces.push(outside)
    rest = clipLinear(rest, inside.a, inside.b, inside.c)
    if (rest.length < 3) break
  }
  return pieces
}

export function visibleRoofPieces(planes: RoofPlane[]): Piece[] {
  return planes.flatMap((plane) => {
    let pieces = [clean(plane.polygon)]
    for (const other of planes) {
      if (other.group === plane.group) continue
      const coincident =
        Math.abs(other.gx - plane.gx) < EPS &&
        Math.abs(other.gz - plane.gz) < EPS &&
        Math.abs(other.c - plane.c) < EPS
      // One plane deterministically owns coincident sheets. Non-coincident equality
      // is only a fold line, so it needs no epsilon bias and cannot leave a sliver.
      if (coincident && plane.group < other.group) continue
      const cutter = clipLinear(other.polygon, other.gx - plane.gx, other.gz - plane.gz, other.c - plane.c)
      if (cutter.length < 3 || Math.abs(area(cutter)) <= EPS) continue
      pieces = pieces.flatMap((piece) => subtractConvex(piece, cutter))
    }
    return pieces
      .filter((piece) => piece.length >= 3 && Math.abs(area(piece)) > EPS)
      .map((polygon) => ({ plane, polygon }))
  })
}

export function roofPlaneHeightAt(planes: RoofPlane[], point: Point) {
  let height = -Infinity
  for (const plane of planes) {
    const ring = clean(plane.polygon)
    const inside = ring.every((a, i) => {
      const b = ring[(i + 1) % ring.length]
      return (b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x) >= -1e-7
    })
    if (inside) height = Math.max(height, planeHeight(plane, point.x, point.z))
  }
  return height
}

function edgeKey(a: Point, b: Point) {
  const key = (p: Point) => `${p.x.toFixed(6)},${p.z.toFixed(6)}`
  const first = key(a),
    second = key(b)
  return first < second ? `${first}|${second}` : `${second}|${first}`
}

/** Split at T-junctions before classifying folds, so no trim follows a seam. */
function roofEdges(pieces: Piece[]) {
  const edges = new Map<string, Edge>(),
    points = pieces.flatMap((piece) => piece.polygon)
  for (const { plane, polygon } of pieces)
    for (let i = 0; i < polygon.length; i++) {
      const start = polygon[i],
        end = polygon[(i + 1) % polygon.length],
        dx = end.x - start.x,
        dz = end.z - start.z
      const length = Math.hypot(dx, dz)
      if (length < EPS) continue
      const cuts = [0, 1]
      for (const point of points) {
        const t = ((point.x - start.x) * dx + (point.z - start.z) * dz) / (length * length)
        if (t <= EPS || t >= 1 - EPS) continue
        const error = Math.abs(dx * (point.z - start.z) - dz * (point.x - start.x)) / length
        if (error < 1e-7) cuts.push(t)
      }
      const sorted = [...new Set(cuts.map((cut) => Number(cut.toFixed(8))))].sort((a, b) => a - b)
      const at = (t: number): Vertex => [
        start.x + dx * t,
        planeHeight(plane, start.x + dx * t, start.z + dz * t),
        start.z + dz * t,
      ]
      for (let j = 0; j < sorted.length - 1; j++) {
        const a = at(sorted[j]),
          b = at(sorted[j + 1]),
          key = edgeKey({ x: a[0], z: a[2] }, { x: b[0], z: b[2] })
        const edge = edges.get(key) || { a, b, owners: new Map<string, Owner>() }
        edge.owners.set(plane.id, { plane, inward: { x: -dz / length, z: dx / length } })
        edges.set(key, edge)
      }
    }
  return edges
}

export function solvedRoofLayout(pieces: Piece[]) {
  const faces: RoofFace[] = [],
    eaves: [Vertex, Vertex][] = [],
    barge: [Vertex, Vertex][] = []
  const ridge: [Vertex, Vertex][] = [],
    hips: [Vertex, Vertex][] = [],
    valleys: [Vertex, Vertex][] = []
  for (const { plane, polygon } of pieces)
    for (let i = 1; i < polygon.length - 1; i++)
      faces.push(
        [polygon[0], polygon[i], polygon[i + 1]].map(
          (p) => [p.x, planeHeight(plane, p.x, p.z), p.z] as Vertex,
        ),
      )
  for (const { a, b, owners } of roofEdges(pieces).values()) {
    if (owners.size === 1) {
      ;(Math.abs(a[1] - b[1]) < 1e-7 ? eaves : barge).push([a, b])
      continue
    }
    if (owners.size !== 2) continue
    const [own, other] = [...owners.values()],
      x = (a[0] + b[0]) / 2 + own.inward.x * 1e-5,
      z = (a[2] + b[2]) / 2 + own.inward.z * 1e-5
    const delta = planeHeight(other.plane, x, z) - planeHeight(own.plane, x, z)
    if (delta < -1e-7) valleys.push([a, b])
    else if (delta > 1e-7) (Math.abs(a[1] - b[1]) < 1e-7 ? ridge : hips).push([a, b])
  }
  return { faces, gables: [], eaves, barge, ridge, hips, valleys }
}
