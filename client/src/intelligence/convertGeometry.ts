import type { Level, Point, Slab, Wall } from '../domain/types'
import { atWall, nearestWallOffset, wallLength } from '../geometry/math'

const round = (value: number, precision: number) => Number(value.toFixed(precision))

/**
 * Removes repeated closing vertices and walks the ring from the same vertex in
 * the same direction, so two descriptions of one polygon compare equal no matter
 * where the AI started drawing or which winding it used.
 */
function canonicalRing(polygon: Point[], precision = 3): Point[] {
  const ring: Point[] = []
  for (const point of polygon) {
    const next = { x: round(point.x, precision), z: round(point.z, precision) }
    const previous = ring.at(-1)
    if (!previous || previous.x !== next.x || previous.z !== next.z) ring.push(next)
  }
  if (ring.length > 1) {
    const first = ring[0],
      last = ring.at(-1)!
    if (first.x === last.x && first.z === last.z) ring.pop()
  }
  if (ring.length < 3) return ring
  const signedArea = ring.reduce((sum, point, index) => {
    const next = ring[(index + 1) % ring.length]
    return sum + point.x * next.z - next.x * point.z
  }, 0)
  const oriented = signedArea < 0 ? [...ring].reverse() : ring
  const key = (points: Point[]) => points.map((point) => `${point.x},${point.z}`).join(';')
  let best = oriented,
    bestKey = key(oriented)
  for (let index = 1; index < oriented.length; index++) {
    const rotated = [...oriented.slice(index), ...oriented.slice(0, index)],
      candidate = key(rotated)
    if (candidate < bestKey) {
      best = rotated
      bestKey = candidate
    }
  }
  return best
}

export function polygonIdentity(polygon: Point[], precision = 3): string {
  return canonicalRing(polygon, precision)
    .map((point) => `${point.x.toFixed(precision)},${point.z.toFixed(precision)}`)
    .join(';')
}

/** Compares rings within a centimetre-scale tolerance regardless of start vertex or winding. */
export function polygonsEquivalent(a: Point[], b: Point[], tolerance = 0.08): boolean {
  if (a.length !== b.length || a.length < 3) return false
  const left = a.filter(
      (point, index) => index === 0 || Math.hypot(point.x - a[index - 1].x, point.z - a[index - 1].z) > 1e-6,
    ),
    right = b.filter(
      (point, index) => index === 0 || Math.hypot(point.x - b[index - 1].x, point.z - b[index - 1].z) > 1e-6,
    )
  if (left.length !== right.length) return false
  const near = (one: Point, two: Point) => Math.hypot(one.x - two.x, one.z - two.z) <= tolerance
  for (const reverse of [false, true]) {
    const ring = reverse ? [...left].reverse() : left
    for (let start = 0; start < right.length; start++) {
      let matches = true
      for (let offset = 0; offset < ring.length && matches; offset++)
        matches = near(ring[offset], right[(start + offset) % right.length])
      if (matches) return true
    }
  }
  return false
}

export function deduplicateRooms(
  level: Level,
  warnings: string[],
  candidateIds = new Map<string, string>(),
) {
  const kept: Array<{ id: string; polygon: Point[] }> = []
  level.rooms = level.rooms.filter((room) => {
    const duplicate = kept.find((item) => polygonsEquivalent(item.polygon, room.polygon))
    if (duplicate) {
      warnings.push(
        `Duplicate room ${candidateIds.get(room.id) || room.id} merged into ${candidateIds.get(duplicate.id) || duplicate.id}; one finish surface is retained.`,
      )
      return false
    }
    kept.push({ id: room.id, polygon: room.polygon })
    return true
  })
}

const sameOpening = (a: Slab['openings'][number], b: Slab['openings'][number]) =>
  a.id === b.id || polygonsEquivalent(a.polygon, b.polygon, 0.05)

/** Deduplicating a slab must not discard the stairs, shafts or voids cut through it. */
function mergeSlabOpenings(target: Slab, duplicate: Slab) {
  target.openings ||= []
  for (const opening of duplicate.openings || [])
    if (!target.openings.some((existing) => sameOpening(existing, opening)))
      target.openings.push(structuredClone(opening))
  if (duplicate.autoFromWalls === false) target.autoFromWalls = false
}

export function deduplicateSlabs(level: Level, warnings: string[]) {
  const kept: Slab[] = []
  level.slabs = (level.slabs || []).filter((slab) => {
    const duplicate = kept.find(
      (item) =>
        Math.abs(item.elevation - slab.elevation) < 0.001 && polygonsEquivalent(item.polygon, slab.polygon),
    )
    if (duplicate) {
      mergeSlabOpenings(duplicate, slab)
      warnings.push(
        `Duplicate slab ${slab.id} merged into ${duplicate.id}; one floor surface is retained and its openings are combined.`,
      )
      return false
    }
    kept.push(slab)
    return true
  })
}

type OpeningLike = {
  wallId: string
  offset: number
  width: number
  height: number
  sill?: number
}

/** Re-accepting the same interpretation must not stack identical doors or windows. */
export function deduplicateOpenings(level: Level, warnings: string[] = []) {
  const kept: Array<OpeningLike & { kind: string }> = []
  const filter = <T extends OpeningLike>(items: T[], kind: string) =>
    items.filter((item) => {
      // Offsets can shift by a millimetre when a duplicate wall is extended or
      // re-projected, so compare geometry with a small tolerance instead of
      // exact rounded strings.
      const duplicate = kept.find(
        (entry) =>
          entry.kind === kind &&
          entry.wallId === item.wallId &&
          Math.abs(entry.offset - item.offset) <= 0.02 &&
          Math.abs(entry.width - item.width) <= 0.02 &&
          Math.abs(entry.height - item.height) <= 0.02 &&
          Math.abs((entry.sill ?? 0) - (item.sill ?? 0)) <= 0.02,
      )
      if (duplicate) {
        warnings.push(`Duplicate ${kind} ${item.wallId} at ${item.offset.toFixed(2)}m removed.`)
        return false
      }
      kept.push({ kind, ...item })
      return true
    })
  level.doors = filter(level.doors, 'door')
  level.windows = filter(level.windows, 'window')
  if (level.passages) level.passages = filter(level.passages, 'passage')
}

const unit = (wall: Wall) => {
  const length = Math.max(0.00001, wallLength(wall))
  return { x: (wall.end.x - wall.start.x) / length, z: (wall.end.z - wall.start.z) / length, length }
}

/**
 * Two straight walls are duplicates when the shorter one lies almost entirely
 * on the longer one. Perpendicular returns, adjacent collinear walls and short
 * stubs are left alone: only overlapping traces of the same wall merge.
 */
function duplicatePair(longer: Wall, shorter: Wall): boolean {
  if (longer.curve || shorter.curve) return false
  const long = unit(longer),
    short = unit(shorter)
  if (short.length < 0.4) return false
  if (Math.abs(long.x * short.x + long.z * short.z) < 0.995) return false
  const perpendicular = (point: Point) => (point.x - longer.start.x) * long.z - (point.z - longer.start.z) * long.x
  const tolerance = Math.max(0.06, Math.min(longer.thickness, shorter.thickness) * 0.5)
  if (Math.abs(perpendicular(shorter.start)) > tolerance) return false
  if (Math.abs(perpendicular(shorter.end)) > tolerance) return false
  const along = (point: Point) => (point.x - longer.start.x) * long.x + (point.z - longer.start.z) * long.z
  const start = Math.min(along(shorter.start), along(shorter.end)),
    end = Math.max(along(shorter.start), along(shorter.end)),
    overlap = Math.min(end, long.length) - Math.max(start, 0)
  return overlap >= short.length * 0.9
}

function extendWall(level: Level, wall: Wall, duplicate: Wall) {
  if (wall.curve) return
  const direction = unit(wall),
    points = [duplicate.start, duplicate.end].map((point) => ({
      along: (point.x - wall.start.x) * direction.x + (point.z - wall.start.z) * direction.z,
      point,
    }))
  const start = Math.min(...points.map((item) => item.along)),
    end = Math.max(...points.map((item) => item.along)),
    extendsStart = start < -0.01,
    // Both endpoints are derived from the original origin before either is
    // written; updating start first would shift the computed end.
    nextStart = extendsStart
      ? { x: wall.start.x + direction.x * start, z: wall.start.z + direction.z * start }
      : wall.start,
    nextEnd =
      end > direction.length + 0.01
        ? { x: wall.start.x + direction.x * end, z: wall.start.z + direction.z * end }
        : wall.end
  if (extendsStart)
    for (const opening of [...level.doors, ...level.windows, ...(level.passages || [])])
      if (opening.wallId === wall.id) opening.offset += -start
  wall.start = nextStart
  wall.end = nextEnd
  if (duplicate.kind === 'exterior' && wall.kind !== 'exterior') wall.kind = 'exterior'
}

function nearestPointOnWall(wall: Wall, offset: number) {
  return atWall(wall, offset)
}

function remapHostedOpenings(
  level: Level,
  dropped: Map<string, Wall>,
  aliases: Map<string, string>,
) {
  const collections: Array<{ wallId: string; offset: number; width: number }> = [
    ...level.doors,
    ...level.windows,
    ...(level.passages || []),
  ]
  for (const opening of collections) {
    const targetId = aliases.get(opening.wallId)
    if (!targetId) continue
    const oldWall = dropped.get(opening.wallId),
      newWall = level.walls.find((wall) => wall.id === targetId)
    if (oldWall && newWall) {
      const centre = nearestPointOnWall(oldWall, opening.offset + opening.width / 2),
        projected = nearestWallOffset(newWall, centre),
        length = wallLength(newWall)
      opening.offset = Math.max(0, Math.min(length - opening.width, projected.offset - opening.width / 2))
    }
    opening.wallId = targetId
  }
}

/**
 * AI passes often trace the same wall twice. Keeping both duplicates creates
 * zero-area junctions and opening hosts that point at a wall hidden inside
 * another. This keeps the earliest wall, extends it over the duplicate, and
 * remaps every hosted opening to the surviving wall.
 */
export function deduplicateWalls(
  level: Level,
  newWallIds: Set<string>,
  newWallSources: Map<string, string>,
  warnings: string[],
) {
  const kept: Wall[] = [],
    aliases = new Map<string, string>(),
    dropped = new Map<string, Wall>()
  for (const wall of level.walls) {
    if (wall.curve) {
      kept.push(wall)
      continue
    }
    const duplicate = kept.find((candidate) => {
      if (candidate.id === wall.id) return true
      const candidateLength = unit(candidate).length
      return candidateLength >= unit(wall).length
        ? duplicatePair(candidate, wall)
        : // The later pass may trace the same wall longer than the first one.
          duplicatePair(wall, candidate)
    })
    if (!duplicate) {
      kept.push(wall)
      continue
    }
    extendWall(level, duplicate, wall)
    dropped.set(wall.id, wall)
    if (duplicate.id !== wall.id) {
      aliases.set(wall.id, duplicate.id)
      newWallIds.delete(wall.id)
      if (newWallSources.has(wall.id) && !newWallSources.has(duplicate.id))
        newWallSources.set(duplicate.id, newWallSources.get(wall.id)!)
    }
    warnings.push(
      `Duplicate wall ${newWallSources.get(wall.id) || wall.id} merged into ${newWallSources.get(duplicate.id) || duplicate.id}; one wall and its openings are retained.`,
    )
  }
  level.walls = kept
  if (aliases.size) remapHostedOpenings(level, dropped, aliases)
  return aliases
}

/**
 * Endpoint snapping never joins both ends of one wall into a junction. Without
 * that guard a short return is pulled into the averaged corner while its own
 * endpoints are restored, leaving the neighbouring walls detached.
 */
export function snapWallEndpoints(walls: { start: Point; end: Point }[], tolerance = 0.08) {
  const points: Array<{ point: Point; segment: number }> = []
  walls.forEach((wall, segment) => {
    points.push({ point: wall.start, segment }, { point: wall.end, segment })
  })
  const parent = Array.from({ length: points.length }, (_, index) => index),
    members = new Map<number, Set<number>>(),
    clusterPoints = new Map<number, Point[]>()
  points.forEach((entry, index) => {
    members.set(index, new Set([entry.segment]))
    clusterPoints.set(index, [entry.point])
  })
  const find = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]]
      index = parent[index]
    }
    return index
  }
  const diameter = (items: Point[]) => {
    let longest = 0
    for (let first = 0; first < items.length; first++)
      for (let second = first + 1; second < items.length; second++)
        longest = Math.max(
          longest,
          Math.hypot(items[first].x - items[second].x, items[first].z - items[second].z),
        )
    return longest
  }
  const pairs: Array<{ first: number; second: number; distance: number }> = []
  for (let first = 0; first < points.length; first++)
    for (let second = first + 1; second < points.length; second++) {
      if (points[first].segment === points[second].segment) continue
      const distance = Math.hypot(
        points[second].point.x - points[first].point.x,
        points[second].point.z - points[first].point.z,
      )
      if (distance <= tolerance) pairs.push({ first, second, distance })
    }
  pairs.sort((a, b) => a.distance - b.distance)
  for (const pair of pairs) {
    const first = find(pair.first),
      second = find(pair.second)
    if (first === second) continue
    const firstMembers = members.get(first)!,
      secondMembers = members.get(second)!
    // Joining two clusters that already contain the same wall would collapse it.
    if ([...firstMembers].some((segment) => secondMembers.has(segment))) continue
    const combined = [...(clusterPoints.get(first) || []), ...(clusterPoints.get(second) || [])]
    if (diameter(combined) > tolerance * 1.5) continue
    parent[second] = first
    secondMembers.forEach((segment) => firstMembers.add(segment))
    members.delete(second)
    clusterPoints.set(first, combined)
    clusterPoints.delete(second)
  }
  const centroids = new Map<number, Point>()
  for (const [root, items] of clusterPoints) {
    centroids.set(root, {
      x: items.reduce((sum, point) => sum + point.x, 0) / items.length,
      z: items.reduce((sum, point) => sum + point.z, 0) / items.length,
    })
  }
  const snapped = new Map<number, Point>()
  for (let index = 0; index < points.length; index++) snapped.set(index, centroids.get(find(index))!)
  return snapped
}
