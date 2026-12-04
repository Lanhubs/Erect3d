import type { Point, Wall } from '../../domain/types'
import { atWall, distance, wallLength } from '../math'
import type { CrossConnection, EndConnection, WallCap, WallEnd } from './types'

const tangent = (wall: Wall) => {
  const length = wallLength(wall)
  return { x: (wall.end.x - wall.start.x) / length, z: (wall.end.z - wall.start.z) / length }
}
const normal = (direction: Point) => ({ x: -direction.z, z: direction.x })
const add = (point: Point, direction: Point, amount: number) => ({
  x: point.x + direction.x * amount,
  z: point.z + direction.z * amount,
})
const away = (wall: Wall, end: WallEnd) => {
  const direction = tangent(wall)
  return end === 'start' ? direction : { x: -direction.x, z: -direction.z }
}
const finite = (point: Point | null): point is Point =>
  !!point && Number.isFinite(point.x) && Number.isFinite(point.z)

function intersection(a: Point, da: Point, b: Point, db: Point): Point | null {
  const denominator = da.x * db.z - da.z * db.x
  if (Math.abs(denominator) < 1e-8) return null
  const qx = b.x - a.x,
    qz = b.z - a.z,
    t = (qx * db.z - qz * db.x) / denominator
  return add(a, da, t)
}

export function freeCap(wall: Wall, offset: number, thickness = wall.thickness): WallCap {
  const center = atWall(wall, offset),
    n = normal(tangent(wall)),
    half = thickness / 2
  return { left: add(center, n, half), right: add(center, n, -half), joined: false }
}

/** Cap both wall faces against the face of a wall it terminates on. */
function buttCap(wall: Wall, other: Wall, at: Point, outward: Point, thickness: number): WallCap | null {
  const t = tangent(wall),
    otherT = tangent(other),
    otherN = normal(otherT),
    side = Math.sign(outward.x * otherN.x + outward.z * otherN.z) || 1,
    face = add(other.start, otherN, (side * other.thickness) / 2),
    n = normal(t),
    left = intersection(add(wall.start, n, thickness / 2), t, face, otherT),
    right = intersection(add(wall.start, n, -thickness / 2), t, face, otherT),
    limit = Math.max(0.8, (thickness + other.thickness) * 3)
  if (!finite(left) || !finite(right) || distance(left, at) > limit || distance(right, at) > limit)
    return null
  return { left, right, joined: true }
}

/** A mitred end fan. Adjacent rays share one face intersection, never an overlap. */
function cornerCap(
  wall: Wall,
  end: WallEnd,
  connection: Extract<EndConnection, { kind: 'corner' }>,
  thickness: number,
) {
  const at = wall[end],
    rays = [
      { wall, away: away(wall, end) },
      ...connection.neighbours.map((item) => ({ wall: item.wall, away: away(item.wall, item.end) })),
    ].map((ray) => ({ ...ray, angle: Math.atan2(ray.away.z, ray.away.x) }))
  rays.sort((a, b) => a.angle - b.angle)
  const index = rays.findIndex((ray) => ray.wall === wall),
    self = rays[index],
    next = rays[(index + 1) % rays.length],
    previous = rays[(index + rays.length - 1) % rays.length],
    n = normal(self.away),
    left = intersection(
      add(at, n, thickness / 2),
      self.away,
      add(at, normal(next.away), -next.wall.thickness / 2),
      next.away,
    ),
    right = intersection(
      add(at, n, -thickness / 2),
      self.away,
      add(at, normal(previous.away), previous.wall.thickness / 2),
      previous.away,
    ),
    limit = Math.max(0.8, (thickness + Math.max(next.wall.thickness, previous.wall.thickness)) * 3)
  if (!finite(left) || !finite(right) || distance(left, at) > limit || distance(right, at) > limit)
    return null
  // At the end cap the outgoing direction is reversed, swapping left and right.
  return end === 'start' ? { left, right, joined: true } : { left: right, right: left, joined: true }
}

export function endCap(
  wall: Wall,
  end: WallEnd,
  connection: EndConnection,
  thickness = wall.thickness,
): WallCap {
  const fallback = () => freeCap(wall, end === 'start' ? 0 : wallLength(wall), thickness)
  if (connection.kind === 'free' || wall.curve) return fallback()
  const cap =
    connection.kind === 'corner'
      ? cornerCap(wall, end, connection, thickness)
      : buttCap(wall, connection.wall, wall[end], away(wall, end), thickness)
  return cap ?? fallback()
}

export function crossCaps(wall: Wall, cross: CrossConnection, thickness = wall.thickness) {
  const at = atWall(wall, cross.offset),
    t = tangent(wall),
    before = buttCap(wall, cross.wall, at, { x: -t.x, z: -t.z }, thickness),
    after = buttCap(wall, cross.wall, at, t, thickness)
  return {
    before: before ?? freeCap(wall, cross.offset, thickness),
    after: after ?? freeCap(wall, cross.offset, thickness),
  }
}
