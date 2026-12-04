import type { Level, Point, Room } from '../domain/types'
import { nearestWallOffset } from '../geometry/math'
import { containsPoint } from '../geometry/polygons'
import { furnitureCatalogEntry } from './catalog'
import { furnitureIssues, newFurniture } from './entities'
import type { FurnitureObject, FurnitureType } from './types'

function polygonArea(poly: Point[]) {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    area += a.x * b.z - b.x * a.z
  }
  return Math.abs(area) / 2
}

const centroid = (poly: Point[]): Point =>
  poly.length
    ? {
        x: poly.reduce((s, p) => s + p.x, 0) / poly.length,
        z: poly.reduce((s, p) => s + p.z, 0) / poly.length,
      }
    : { x: 0, z: 0 }

function selectTargetRooms(level: Level, type: FurnitureType, preferredRoomId?: string): Room[] {
  const meta = furnitureCatalogEntry(type)
  const rooms = [...level.rooms]
  const score = (room: Room) => {
    const nameMatch = meta.allowedRooms.test(`${room.name} ${room.category || ''}`) ? 10 : 0
    const preferred = preferredRoomId && room.id === preferredRoomId ? 20 : 0
    const crowding = (level.furniture || []).filter((f) => f.roomId === room.id).length
    return preferred + nameMatch + Math.min(4, polygonArea(room.polygon) / 10) - crowding * 0.6
  }
  return rooms.sort((a, b) => score(b) - score(a))
}

function edgeWallThickness(level: Level, midpoint: Point) {
  let thickness = 0.16
  let best = Infinity
  for (const wall of level.walls) {
    const d = nearestWallOffset(wall, midpoint).distance
    if (d < best && d < wall.thickness + 0.35) {
      best = d
      thickness = wall.thickness
    }
  }
  return thickness
}

function candidatePosesForPolygon(
  polygon: Point[],
  level: Level,
  depth: number,
  wallAlignment: 'back' | 'freestanding',
): Array<{ position: Point; rotation: number; wallBacked: boolean }> {
  const poses: Array<{ position: Point; rotation: number; wallBacked: boolean }> = []
  if (polygon.length < 3) return poses
  const center = centroid(polygon)
  const fractions = [0.5, 0.3, 0.7, 0.2, 0.8]
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len = Math.hypot(dx, dz)
    if (len < 0.45) continue
    let nx = -dz / len
    let nz = dx / len
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    if (!containsPoint(polygon, { x: mid.x + nx * 0.12, z: mid.z + nz * 0.12 })) {
      nx = -nx
      nz = -nz
    }
    if (!containsPoint(polygon, { x: mid.x + nx * 0.12, z: mid.z + nz * 0.12 })) continue
    const rot = Math.round((-Math.atan2(nx, nz) * 180) / Math.PI)
    const wallGap = edgeWallThickness(level, mid) / 2 + 0.04
    const offset = wallGap + depth / 2
    for (const f of fractions) {
      poses.push({
        position: { x: a.x + dx * f + nx * offset, z: a.z + dz * f + nz * offset },
        rotation: rot,
        wallBacked: true,
      })
    }
  }
  const rotations = [0, 90, 180, -90]
  if (wallAlignment === 'freestanding') {
    for (const r of rotations) poses.unshift({ position: center, rotation: r, wallBacked: false })
  }
  const xs = polygon.map((p) => p.x)
  const zs = polygon.map((p) => p.z)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  const steps = 4
  for (let ix = 1; ix < steps; ix++) {
    for (let iz = 1; iz < steps; iz++) {
      const pt = { x: minX + ((maxX - minX) * ix) / steps, z: minZ + ((maxZ - minZ) * iz) / steps }
      if (!containsPoint(polygon, pt)) continue
      for (const r of rotations) poses.push({ position: pt, rotation: r, wallBacked: false })
    }
  }
  return poses
}

function scoreCandidate(
  candidate: FurnitureObject,
  level: Level,
  levels: Level[],
  wallBacked: boolean,
  wallAlignment: 'back' | 'freestanding',
) {
  const { issues } = furnitureIssues(candidate, level, levels)
  const issuePenalty = issues.length * 100
  const alignBonus = wallAlignment === 'back' ? (wallBacked ? 8 : 0) : wallBacked ? 0 : 6
  const doorDist = level.doors.reduce((best, door) => {
    const wall = level.walls.find((w) => w.id === door.wallId)
    if (!wall) return best
    const d = Math.hypot(
      candidate.position.x - (wall.start.x + wall.end.x) / 2,
      candidate.position.z - (wall.start.z + wall.end.z) / 2,
    )
    return Math.min(best, d)
  }, 4)
  return -issuePenalty + alignBonus + Math.min(2, doorDist * 0.4)
}

/** Places a new furniture object in an appropriate, collision-free room pose. */
export function placeFurnitureIntelligently(
  level: Level,
  levels: Level[],
  type: FurnitureType,
  options?: { roomId?: string; variant?: string },
): FurnitureObject {
  const meta = furnitureCatalogEntry(type, options?.variant)
  const [width, depth, height] = meta.dimensions
  const seed = newFurniture(level, type, { x: 0, z: 0 })
  seed.width = width
  seed.depth = depth
  seed.height = height
  seed.assetId = meta.variant
  const rooms = selectTargetRooms(level, type, options?.roomId)
  const polygons = rooms.length
    ? rooms.map((r) => ({ poly: r.polygon, id: r.id }))
    : (level.slabs || []).map((s) => ({ poly: s.polygon, id: undefined }))
  let bestObj: FurnitureObject | null = null
  let bestScore = -Infinity
  for (const area of polygons) {
    const poses = candidatePosesForPolygon(area.poly, level, depth, meta.wallAlignment)
    for (const pose of poses) {
      const candidate: FurnitureObject = { ...seed, position: pose.position, rotation: pose.rotation }
      const evalRes = furnitureIssues(candidate, level, levels)
      candidate.roomId = evalRes.roomId ?? area.id
      const score = scoreCandidate(candidate, level, levels, pose.wallBacked, meta.wallAlignment)
      if (score > bestScore) {
        bestScore = score
        bestObj = candidate
      }
      if (evalRes.issues.length === 0 && (meta.wallAlignment !== 'back' || pose.wallBacked)) {
        return candidate
      }
    }
  }
  if (bestObj) return bestObj
  const fallbackPos = polygons[0]?.poly.length ? centroid(polygons[0].poly) : { x: 0, z: 0 }
  return { ...seed, position: fallbackPos, roomId: polygons[0]?.id }
}

/** Finds an improved clear pose for an existing furniture object on the level. */
export function autoPlaceFurnitureInRoom(
  object: FurnitureObject,
  level: Level,
  levels: Level[],
): FurnitureObject | null {
  const room = level.rooms.find((r) => r.id === object.roomId || containsPoint(r.polygon, object.position))
  const poly = room?.polygon || level.slabs?.[0]?.polygon
  if (!poly || poly.length < 3) return null
  const meta = furnitureCatalogEntry(object.type, object.assetId)
  const poses = candidatePosesForPolygon(poly, level, object.depth, meta.wallAlignment)
  let best: FurnitureObject | null = null
  let bestScore = -Infinity
  for (const pose of poses) {
    const candidate: FurnitureObject = { ...object, position: pose.position, rotation: pose.rotation }
    const evalRes = furnitureIssues(candidate, level, levels)
    candidate.roomId = evalRes.roomId ?? object.roomId
    const score = scoreCandidate(candidate, level, levels, pose.wallBacked, meta.wallAlignment)
    if (score > bestScore) {
      bestScore = score
      best = candidate
    }
    if (evalRes.issues.length === 0 && (meta.wallAlignment !== 'back' || pose.wallBacked)) return candidate
  }
  return best
}
