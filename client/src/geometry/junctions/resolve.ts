import type { Point, Wall } from '../../domain/types'
import { distance, wallLength } from '../math'
import { emptyJoin, type WallEnd, type WallJoin } from './types'

const tolerance = 0.035
const ends: WallEnd[] = ['start', 'end']
const point = (wall: Wall, end: WallEnd) => wall[end]
const usable = (wall: Wall) => !wall.curve && wallLength(wall) > tolerance

function crossing(a: Wall, b: Wall) {
  const lengthA = wallLength(a),
    lengthB = wallLength(b),
    rx = (a.end.x - a.start.x) / lengthA,
    rz = (a.end.z - a.start.z) / lengthA,
    sx = (b.end.x - b.start.x) / lengthB,
    sz = (b.end.z - b.start.z) / lengthB,
    denominator = rx * sz - rz * sx
  if (Math.abs(denominator) < 1e-8) return null
  const qx = b.start.x - a.start.x,
    qz = b.start.z - a.start.z,
    ta = (qx * sz - qz * sx) / denominator,
    tb = (qx * rz - qz * rx) / denominator
  if (ta <= tolerance || tb <= tolerance || ta >= lengthA - tolerance || tb >= lengthB - tolerance)
    return null
  return { a: ta, b: tb }
}

/** Exterior, thicker and taller walls run through a crossing; id breaks ties. */
function throughWall(a: Wall, b: Wall) {
  const rank = (wall: Wall) => [wall.kind === 'exterior' ? 2 : wall.kind ? 1 : 0, wall.thickness, wall.height]
  const ra = rank(a),
    rb = rank(b)
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] > rb[i] ? a : b
  return a.id < b.id ? a : b
}

function projection(wall: Wall, target: Point) {
  const length = wallLength(wall),
    dx = (wall.end.x - wall.start.x) / length,
    dz = (wall.end.z - wall.start.z) / length,
    offset = (target.x - wall.start.x) * dx + (target.z - wall.start.z) * dz
  if (offset <= tolerance || offset >= length - tolerance) return null
  const closest = { x: wall.start.x + dx * offset, z: wall.start.z + dz * offset }
  return { offset, distance: distance(closest, target) }
}

/** Detect shared-end fans, endpoint-to-face T joins and proper mid-span crossings. */
export function resolveWallJunctions(walls: Wall[]): Map<string, WallJoin> {
  const joins = new Map(walls.map((wall) => [wall.id, emptyJoin()]))
  const lines = walls.filter(usable)
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i],
      joinA = joins.get(a.id)!
    for (let j = i + 1; j < lines.length; j++) {
      const b = lines[j],
        joinB = joins.get(b.id)!
      for (const endA of ends)
        for (const endB of ends)
          if (distance(point(a, endA), point(b, endB)) <= tolerance) {
            if (joinA[endA].kind === 'free') joinA[endA] = { kind: 'corner', neighbours: [] }
            if (joinB[endB].kind === 'free') joinB[endB] = { kind: 'corner', neighbours: [] }
            if (joinA[endA].kind === 'corner') joinA[endA].neighbours.push({ wall: b, end: endB })
            if (joinB[endB].kind === 'corner') joinB[endB].neighbours.push({ wall: a, end: endA })
          }
      const hit = crossing(a, b)
      if (hit) {
        const through = throughWall(a, b)
        if (through === a) joinB.crosses.push({ offset: hit.b, wall: a })
        else joinA.crosses.push({ offset: hit.a, wall: b })
      }
    }
  }
  for (const wall of lines) {
    const join = joins.get(wall.id)!
    for (const end of ends) {
      if (join[end].kind !== 'free') continue
      let best: { wall: Wall; distance: number } | null = null
      for (const other of lines) {
        if (other === wall) continue
        const candidate = projection(other, point(wall, end))
        if (!candidate || candidate.distance > tolerance) continue
        if (!best || candidate.distance < best.distance) best = { wall: other, distance: candidate.distance }
      }
      if (best) join[end] = { kind: 'butt', wall: best.wall }
    }
    join.crosses.sort((a, b) => a.offset - b.offset)
  }
  return joins
}

export const hasWallJoin = (join?: WallJoin) =>
  !!join && (join.start.kind !== 'free' || join.end.kind !== 'free' || join.crosses.length > 0)
