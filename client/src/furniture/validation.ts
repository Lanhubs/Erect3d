import type { Door, Level, Point, Wall } from '../domain/types'
import { atWall, nearestWallOffset, wallTangentAngle } from '../geometry/math'
import { containsPoint } from '../geometry/polygons'
import { furnitureCatalogEntry } from './catalog'
import type { FurnitureObject } from './types'

export function orientedBox(position: Point, width: number, depth: number, rotationDeg: number): Point[] {
  const angle = (rotationDeg * Math.PI) / 180
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => ({
    x: position.x + ((a * width) / 2) * c - ((b * depth) / 2) * s,
    z: position.z + ((a * width) / 2) * s + ((b * depth) / 2) * c,
  }))
}

function project(poly: Point[], ax: number, az: number) {
  let min = Infinity
  let max = -Infinity
  for (const p of poly) {
    const v = p.x * ax + p.z * az
    if (v < min) min = v
    if (v > max) max = v
  }
  return [min, max] as const
}

/** Exact Separating Axis Theorem overlap depth between two convex XZ polygons. */
export function polygonOverlapDepth(a: Point[], b: Point[]) {
  if (a.length < 3 || b.length < 3) return 0
  let minOverlap = Infinity
  for (const ring of [a, b]) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]
      const q = ring[(i + 1) % ring.length]
      const dx = q.x - p.x
      const dz = q.z - p.z
      const len = Math.hypot(dx, dz)
      if (len < 1e-8) continue
      const ax = -dz / len
      const az = dx / len
      const [minA, maxA] = project(a, ax, az)
      const [minB, maxB] = project(b, ax, az)
      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB)
      if (overlap <= 1e-4) return 0
      if (overlap < minOverlap) minOverlap = overlap
    }
  }
  return minOverlap === Infinity ? 0 : minOverlap
}

const chairPair = (a: FurnitureObject, b: FurnitureObject) =>
  (['dining-chair', 'office-chair'].includes(a.type) && ['dining-table', 'desk'].includes(b.type)) ||
  (['dining-chair', 'office-chair'].includes(b.type) && ['dining-table', 'desk'].includes(a.type))

export function collidingFurniture(object: FurnitureObject, level: Level) {
  const polyA = orientedBox(object.position, object.width, object.depth, object.rotation)
  return (level.furniture || []).filter((other) => {
    if (other.id === object.id) return false
    const polyB = orientedBox(other.position, other.width, other.depth, other.rotation)
    const overlap = polygonOverlapDepth(polyA, polyB)
    if (overlap <= 0.015) return false
    // Chairs naturally tuck partially under dining tables or desks.
    if (chairPair(object, other) && overlap <= 0.28) return false
    return true
  })
}

export function doorSwingPolygons(wall: Wall, door: Door): Point[][] {
  if (door.style === 'sectional' || door.width <= 0.1) return []
  const tangent = wallTangentAngle(wall, door.offset + door.width / 2)
  const ux = Math.cos(tangent)
  const uz = Math.sin(tangent)
  const swingSide = door.swing === 'out' ? 1 : -1
  // Local -Z maps to (+sin(tangent), -cos(tangent)) via rotation [0, -tangent, 0] in DoorMesh.
  const nx = -Math.sin(tangent) * swingSide
  const nz = Math.cos(tangent) * swingSide
  const leaves =
    door.style === 'double'
      ? [
          { pivot: atWall(wall, door.offset + 0.06), dir: 1, radius: Math.max(0.2, (door.width - 0.14) / 2) },
          {
            pivot: atWall(wall, door.offset + door.width - 0.06),
            dir: -1,
            radius: Math.max(0.2, (door.width - 0.14) / 2),
          },
        ]
      : [
          {
            pivot: atWall(wall, door.hinge === 'left' ? door.offset + 0.06 : door.offset + door.width - 0.06),
            dir: door.hinge === 'left' ? 1 : -1,
            radius: Math.max(0.2, door.width - 0.14),
          },
        ]
  return leaves.map(({ pivot, dir, radius }) => {
    const pts: Point[] = [pivot]
    for (let i = 0; i <= 5; i++) {
      const theta = (i / 5) * (Math.PI / 2)
      const along = Math.cos(theta) * radius * dir
      const out = Math.sin(theta) * radius
      pts.push({
        x: pivot.x + ux * along + nx * out,
        z: pivot.z + uz * along + nz * out,
      })
    }
    return pts
  })
}

export function blocksDoorSwing(object: FurnitureObject, level: Level) {
  const poly = orientedBox(object.position, object.width, object.depth, object.rotation)
  return level.doors.some((door) => {
    const wall = level.walls.find((w) => w.id === door.wallId)
    if (!wall) return false
    return doorSwingPolygons(wall, door).some((swing) => polygonOverlapDepth(poly, swing) > 0.04)
  })
}

export function obstructsWindow(object: FurnitureObject, level: Level) {
  const windows = level.windows || []
  if (!windows.length) return false
  const poly = orientedBox(object.position, object.width, object.depth, object.rotation)
  const samples = [
    ...poly,
    object.position,
    ...poly.map((p, i) => ({ x: (p.x + poly[(i + 1) % 4].x) / 2, z: (p.z + poly[(i + 1) % 4].z) / 2 })),
  ]
  return windows.some((win) => {
    if (object.height <= win.sill + 0.08) return false
    const wall = level.walls.find((w) => w.id === win.wallId)
    if (!wall) return false
    const from = win.offset + 0.05
    const to = win.offset + win.width - 0.05
    return samples.some((pt) => {
      const hit = nearestWallOffset(wall, pt)
      return hit.offset >= from && hit.offset <= to && hit.distance <= wall.thickness / 2 + 0.12
    })
  })
}

const frontAccessTypes = new Set([
  'wardrobe',
  'toilet',
  'bathroom-sink',
  'sink',
  'washing-machine',
  'refrigerator',
  'cooker',
  'kitchen-cabinet',
  'desk',
])

export function lacksFrontAccess(object: FurnitureObject, level: Level) {
  const meta = furnitureCatalogEntry(object.type, object.assetId)
  if (!frontAccessTypes.has(object.type) || meta.frontClearance < 0.55) return false
  const rad = (object.rotation * Math.PI) / 180
  const fx = -Math.sin(rad)
  const fz = Math.cos(rad)
  const stripDepth = 0.28
  const stripCenter = {
    x: object.position.x + fx * (object.depth / 2 + stripDepth / 2 + 0.03),
    z: object.position.z + fz * (object.depth / 2 + stripDepth / 2 + 0.03),
  }
  const strip = orientedBox(stripCenter, Math.max(0.28, object.width * 0.5), stripDepth, object.rotation)
  const room = level.rooms.find((r) => containsPoint(r.polygon, object.position))
  if (room && !containsPoint(room.polygon, stripCenter)) return true
  return (level.furniture || []).some((other) => {
    if (
      other.id === object.id ||
      !['wardrobe', 'bed', 'sofa', 'kitchen-cabinet', 'toilet', 'bathtub'].includes(other.type)
    )
      return false
    return (
      polygonOverlapDepth(strip, orientedBox(other.position, other.width, other.depth, other.rotation)) > 0.08
    )
  })
}
