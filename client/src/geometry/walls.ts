import type { Door, Passage, Point, SiteFence, Wall, WindowUnit } from '../domain/types'
import { atWall, distance, snapCoord, wallLength, wallSubpath } from './math'

export type Solid = { start: number; end: number; bottom: number; top: number }
export type Collider = { a: Point; b: Point; halfWidth: number }
type Opening = { start: number; end: number; bottom: number; top: number }

export function wallSolids(
  wall: Wall,
  doors: Door[],
  windows: WindowUnit[],
  passages: Passage[] = [],
): Solid[] {
  const length = wallLength(wall)
  const openings: Opening[] = [
    ...doors
      .filter((item) => item.wallId === wall.id)
      .map((item) => ({ start: item.offset, end: item.offset + item.width, bottom: 0, top: item.height })),
    ...windows
      .filter((item) => item.wallId === wall.id)
      .map((item) => ({
        start: item.offset,
        end: item.offset + item.width,
        bottom: item.sill,
        top: item.sill + item.height,
      })),
    ...passages
      .filter((item) => item.wallId === wall.id)
      .map((item) => ({ start: item.offset, end: item.offset + item.width, bottom: 0, top: item.height })),
  ].filter((item) => item.end > 0 && item.start < length)
  const cuts = [
    ...new Set([
      0,
      length,
      ...openings.flatMap((item) => [Math.max(0, item.start), Math.min(length, item.end)]),
    ]),
  ].sort((a, b) => a - b)
  const solids: Solid[] = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i],
      end = cuts[i + 1]
    if (end - start < 0.001) continue
    // Every opening that covers this span contributes its blocked vertical band.
    // A door and a transom window may share the same horizontal run; subtracting
    // only the first one would leave glazing buried inside solid wall.
    const covering = openings
      .filter((item) => item.start < end - 0.001 && item.end > start + 0.001)
      .map((item) => ({
        bottom: Math.max(0, item.bottom),
        top: Math.min(wall.height, item.top),
      }))
      .filter((item) => item.top > item.bottom + 0.001)
      .sort((a, b) => a.bottom - b.bottom)
    if (!covering.length) {
      solids.push({ start, end, bottom: 0, top: wall.height })
      continue
    }
    let cursor = 0
    for (const band of covering) {
      if (band.bottom > cursor + 0.001) solids.push({ start, end, bottom: cursor, top: band.bottom })
      cursor = Math.max(cursor, band.top)
    }
    if (cursor < wall.height - 0.001) solids.push({ start, end, bottom: cursor, top: wall.height })
  }
  return solids
}
export function wallRect(wall: Wall, solid: Solid) {
  const a = atWall(wall, solid.start),
    b = atWall(wall, solid.end)
  return {
    center: [snapCoord((a.x + b.x) / 2), snapCoord((solid.bottom + solid.top) / 2), snapCoord((a.z + b.z) / 2)] as [number, number, number],
    size: [snapCoord(solid.end - solid.start), snapCoord(solid.top - solid.bottom), snapCoord(wall.thickness)] as [number, number, number],
    rotation: -Math.atan2(b.z - a.z, b.x - a.x),
  }
}
export function wallRects(wall: Wall, solid: Solid) {
  if (!wall.curve) return [wallRect(wall, solid)]
  const points = wallSubpath(wall, solid.start, solid.end, 0.35)
  return points.slice(0, -1).map((a, index) => {
    const b = points[index + 1]
    return {
      center: [snapCoord((a.x + b.x) / 2), snapCoord((solid.bottom + solid.top) / 2), snapCoord((a.z + b.z) / 2)] as [number, number, number],
      size: [snapCoord(distance(a, b)), snapCoord(solid.top - solid.bottom), snapCoord(wall.thickness)] as [number, number, number],
      rotation: -Math.atan2(b.z - a.z, b.x - a.x),
    }
  })
}
function pointOnSegment(start: Point, end: Point, distance: number): Point {
  const length = Math.hypot(end.x - start.x, end.z - start.z) || 1
  const ratio = Math.max(0, Math.min(1, distance / length))
  return { x: start.x + (end.x - start.x) * ratio, z: start.z + (end.z - start.z) * ratio }
}

export function siteFenceColliders(fence?: SiteFence): Collider[] {
  if (!fence || fence.enabled === false) return []
  const colliders: Collider[] = []
  for (const segment of fence.segments) {
    const gates = [...fence.gates]
      .filter((item) => item.segmentId === segment.id)
      .sort((a, b) => a.offset - b.offset)
    let cursor = 0
    const totalLength = Math.hypot(segment.end.x - segment.start.x, segment.end.z - segment.start.z)
    for (const gate of gates) {
      const start = gate.offset
      const end = gate.offset + gate.width
      if (cursor < start - 0.001) {
        colliders.push({
          a: pointOnSegment(segment.start, segment.end, cursor),
          b: pointOnSegment(segment.start, segment.end, start),
          halfWidth: segment.thickness / 2,
        })
      }
      cursor = Math.max(cursor, end)
    }
    if (totalLength - cursor > 0.001) {
      colliders.push({
        a: pointOnSegment(segment.start, segment.end, cursor),
        b: segment.end,
        halfWidth: segment.thickness / 2,
      })
    }
  }
  return colliders
}

export function buildColliders(
  walls: Wall[],
  doors: Door[],
  windows: WindowUnit[],
  openDoors?: ReadonlySet<string>,
  passages: Passage[] = [],
  siteFence?: SiteFence,
): Collider[] {
  const structure = walls.flatMap((wall) =>
    wallSolids(wall, doors, windows, passages)
      .filter((solid) => solid.bottom < 1.1)
      .flatMap((solid) => {
        const points = wallSubpath(wall, solid.start, solid.end, 0.35)
        return points
          .slice(0, -1)
          .map((a, index) => ({ a, b: points[index + 1], halfWidth: wall.thickness / 2 }))
      }),
  )
  const leaves = !openDoors
    ? []
    : doors
        .filter((door) => !openDoors.has(door.id))
        .flatMap((door) => {
          const wall = walls.find((item) => item.id === door.wallId)
          return wall
            ? [{ a: atWall(wall, door.offset), b: atWall(wall, door.offset + door.width), halfWidth: 0.04 }]
            : []
        })
  return [...structure, ...leaves, ...siteFenceColliders(siteFence)]
}
export function collidesPrepared(point: Point, radius: number, colliders: Collider[]): boolean {
  return colliders.some(({ a, b, halfWidth }) => {
    const dx = b.x - a.x,
      dz = b.z - a.z
    const t = Math.max(
      0,
      Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / Math.max(dx * dx + dz * dz, 0.00001)),
    )
    return Math.hypot(point.x - a.x - t * dx, point.z - a.z - t * dz) < radius + halfWidth
  })
}
export const collides = (
  point: Point,
  radius: number,
  walls: Wall[],
  doors: Door[],
  windows: WindowUnit[],
  passages: Passage[] = [],
  siteFence?: SiteFence,
) => collidesPrepared(point, radius, buildColliders(walls, doors, windows, undefined, passages, siteFence))
