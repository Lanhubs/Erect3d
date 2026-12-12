import type { Candidate, AnalysisInput } from '../../../api/src/contracts/analysis'
import type { Door, Level, Passage, Project, Point, Wall, WindowUnit } from '../domain/types'
import { furnitureTypes } from '../furniture/types'
import { ProposalError as ApiError } from './errors'
import { projectOpening } from '../geometry/openingProjection'
import { atWall, nearestWallOffset, wallLength } from '../geometry/math'
import { validateOpening, type HostedOpening } from '../geometry/openingValidation'
import { constructionAssumptions } from './constructionAssumptions'
import { candidateFurniture } from './candidateFurniture'
import { furnitureIssues } from '../furniture/entities'
import { roomFinish } from './roomFinish'
import {
  deduplicateRooms,
  deduplicateSlabs,
  deduplicateWalls,
  polygonsEquivalent,
  snapWallEndpoints,
} from './convertGeometry'

import { enclosedSpaces } from '../geometry/roomTopology'
import { newSlab } from '../domain/levels'
import { acceptCirculation } from './circulation'
import { removeProposal } from './removeProposal'

export function imageToWorld(
  point: { x: number; y: number },
  width: number,
  height: number,
  input: AnalysisInput,
): Point {
  return {
    x:
      (point.x * width - input.calibration.a.x) * input.calibration.metresPerPixel +
      (input.alignment?.x || 0),
    z:
      (point.y * height - input.calibration.a.z) * input.calibration.metresPerPixel +
      (input.alignment?.z || 0),
  }
}

/**
 * Ray-casting point-in-polygon test. Returns true if the point is inside the polygon.
 */
function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x
    const zi = polygon[i].z
    const xj = polygon[j].x
    const zj = polygon[j].z
    if (
      (zi > point.z) !== (zj > point.z) &&
      point.x < ((xj - xi) * (point.z - zi)) / (zj - zi) + xi
    ) {
      inside = !inside
    }
  }
  return inside
}

function pointToLineDistance(point: Point, lineStart: Point, lineEnd: Point): number {
  const A = point.x - lineStart.x
  const B = point.z - lineStart.z
  const C = lineEnd.x - lineStart.x
  const D = lineEnd.z - lineStart.z
  const dot = A * C + B * D
  const lenSq = C * C + D * D
  let param = -1
  if (lenSq !== 0) param = dot / lenSq
  let xx: number, zz: number
  if (param < 0) {
    xx = lineStart.x
    zz = lineStart.z
  } else if (param > 1) {
    xx = lineEnd.x
    zz = lineEnd.z
  } else {
    xx = lineStart.x + param * C
    zz = lineStart.z + param * D
  }
  return Math.hypot(point.x - xx, point.z - zz)
}

/**
 * A room label polygon must not swallow a traced interior partition. Sampling
 * ignores walls that merely run along the room boundary (their centreline stays
 * within half a wall thickness of an edge) and flags only real interior spans.
 */
function roomContainsInteriorWall(polygon: Point[], wall: Wall): boolean {
  if (wall.curve) return false
  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z)
  if (length < 0.5) return false
  const threshold = Math.max(0.15, wall.thickness / 2 + 0.05)
  let interiorSamples = 0
  for (let travelled = 0.25; travelled < length; travelled += 0.25) {
    const t = travelled / length,
      point = {
        x: wall.start.x + (wall.end.x - wall.start.x) * t,
        z: wall.start.z + (wall.end.z - wall.start.z) * t,
      }
    if (!pointInPolygon(point, polygon)) continue
    let edgeDistance = Number.POSITIVE_INFINITY
    for (let index = 0; index < polygon.length; index++) {
      const next = polygon[(index + 1) % polygon.length]
      edgeDistance = Math.min(edgeDistance, pointToLineDistance(point, polygon[index], next))
    }
    if (edgeDistance > threshold) interiorSamples++
  }
  return interiorSamples >= 2
}

function polygonArea(polygon: Point[]): number {
  let area = 0
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index],
      b = polygon[(index + 1) % polygon.length]
    area += a.x * b.z - b.x * a.z
  }
  return area / 2
}

function polygonCentroid(polygon: Point[]): Point {
  const area = polygonArea(polygon)
  if (Math.abs(area) < 1e-9)
    return {
      x: polygon.reduce((sum, point) => sum + point.x, 0) / Math.max(1, polygon.length),
      z: polygon.reduce((sum, point) => sum + point.z, 0) / Math.max(1, polygon.length),
    }
  let x = 0,
    z = 0
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index],
      b = polygon[(index + 1) % polygon.length],
      cross = a.x * b.z - b.x * a.z
    x += (a.x + b.x) * cross
    z += (a.z + b.z) * cross
  }
  return { x: x / (6 * area), z: z / (6 * area) }
}

/** Sutherland–Hodgman clip to the side of a wall that contains the room centre. */
function clipPolygonToWall(polygon: Point[], wall: Wall, centre: Point): Point[] {
  const dx = wall.end.x - wall.start.x,
    dz = wall.end.z - wall.start.z,
    side = (point: Point) => (point.x - wall.start.x) * dz - (point.z - wall.start.z) * dx,
    keepSign = Math.sign(side(centre)) || 1,
    inside = (point: Point) => side(point) * keepSign >= -1e-9,
    result: Point[] = []
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index],
      b = polygon[(index + 1) % polygon.length],
      aInside = inside(a),
      bInside = inside(b)
    if (aInside) result.push(a)
    if (aInside !== bInside) {
      const sa = side(a) * keepSign,
        sb = side(b) * keepSign,
        t = sa / (sa - sb)
      result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
    }
  }
  return result.filter(
    (point, index) =>
      index === 0 || Math.hypot(point.x - result[index - 1].x, point.z - result[index - 1].z) > 1e-6,
  )
}

export function convertProposal(
  project: Project,
  input: AnalysisInput,
  analysisId: string,
  candidates: Candidate[],
  dimensions: { width: number; height: number },
  makeId?: (candidateId: string, suffix: string) => string,
) {
  const document = structuredClone(project)
  const building = document.buildings.find((building) =>
    building.levels.some((level) => level.id === input.levelId),
  )!
  const level = building?.levels.find((level) => level.id === input.levelId)
  if (!level || level.locked) throw new ApiError(409, 'LEVEL_LOCKED', 'Target level is unavailable or locked')
  const chosen = candidates.filter((item) => item.action !== 'remove')
  const world = (point: { x: number; y: number }) =>
    imageToWorld(point, dimensions.width, dimensions.height, input)
  const previewIds = new Map<string, string>()
  const entityId = (candidateId: string, suffix = '') => {
    if (makeId) return makeId(candidateId, suffix)
    const key = candidateId + ':' + suffix
    if (!previewIds.has(key)) previewIds.set(key, 'preview_' + previewIds.size)
    return previewIds.get(key)!
  }
  const hostMap = new Map<string, Wall[]>()
  const newWallIds = new Set<string>()
  const newWallSources = new Map<string, string>()
  // Wall candidates inside a recognised stair footprint are reclassified as
  // stair treads. They are not lost walls and must not block preview.
  const stairTreadCandidates = new Set<string>()
  const warnings: string[] = []
  const roomCandidates: Array<{ candidate: Candidate; points: Point[]; id: string }> = []
  const record = (id: string, candidate: Candidate) => {
    document.interpretation ||= {}
    const previous = document.interpretation[id]
    document.interpretation[id] = {
      ...(previous || { origin: candidate.origin || 'detected', confirmedFields: [] }),
      sourceId: input.sourceId,
      analysisId,
      candidateId: candidate.id,
      inferredFields: constructionAssumptions(candidate).filter(
        (field) => !previous?.confirmedFields.includes(field),
      ),
      evidence: candidate.evidence,
      assumptions: candidate.uncertainties,
    }
  }

  // Candidates have already been classified and reviewed. Do not apply a second
  // OpenCV-only gate here: AI-traced walls and targetId corrections are valid too.
  const wallEndpoints: { start: Point; end: Point }[] = []
  const wallCandidates: Array<{
    candidate: Candidate
    worldPoints: Point[]
    existing: Wall | undefined
  }> = []
  for (const candidate of chosen.filter((candidate) => candidate.kind === 'wall')) {
    const points = candidate.points.map(world)
    if (points.length < 2) {
      warnings.push(
        `Skipping wall ${candidate.id}: requires at least two points, got ${points.length}.`,
      )
      continue
    }
    const existing = candidate.targetId
      ? level.walls.find((wall) => wall.id === candidate.targetId)
      : undefined
    if (candidate.targetId && (!existing || points.length !== 2))
      throw new ApiError(422, 'INVALID_TARGET', 'A wall correction must reference one existing wall')
    wallCandidates.push({ candidate, worldPoints: points, existing })
    // Collect each segment's endpoints for snapping
    for (let index = 0; index < points.length - 1; index++) {
      wallEndpoints.push({ start: points[index], end: points[index + 1] })
    }
  }

  // ---- Pass 2: snap endpoints that should meet at corners ----
  const snapped = snapWallEndpoints(wallEndpoints)

  // ---- Pass 3: build walls with snapped endpoints ----
  let endpointIndex = 0
  for (const { candidate, worldPoints: points, existing } of wallCandidates) {
    const walls: Wall[] = []
    for (let index = 0; index < points.length - 1; index++) {
      const originalStart = points[index],
        originalEnd = points[index + 1],
        originalLength = Math.hypot(originalEnd.x - originalStart.x, originalEnd.z - originalStart.z)
      if (originalLength < 0.001) {
        warnings.push(`Skipping degenerate segment ${index + 1} of wall ${candidate.id}.`)
        endpointIndex += 2
        continue
      }
      let start = snapped.get(endpointIndex)!,
        end = snapped.get(endpointIndex + 1)!
      // Snapping must never collapse a valid segment or move arc endpoints away
      // from their declared centre/radius.
      if (candidate.curve || Math.hypot(end.x - start.x, end.z - start.z) < 0.001) {
        start = originalStart
        end = originalEnd
      }
      const wall: Wall = {
        material: 'plaster',
        ...existing,
        id: existing?.id || entityId(candidate.id, String(index)),
        start,
        end,
        thickness: candidate.thickness
          ? candidate.thickness * dimensions.width * input.calibration.metresPerPixel
          : existing?.thickness || 0.2,
        height: candidate.heightMetres || existing?.height || level.floorToFloorHeight || 3,
        kind: candidate.wallKind || existing?.kind,
      }
      if (candidate.curve) {
        if (points.length !== 2)
          throw new ApiError(422, 'INVALID_CANDIDATE', 'Arc wall requires two endpoints')
        wall.curve = {
          ...candidate.curve,
          center: world(candidate.curve.center),
          radius: candidate.curve.radius * dimensions.width * input.calibration.metresPerPixel,
        }
      }
      walls.push(wall)
      newWallIds.add(wall.id)
      newWallSources.set(wall.id, candidate.id)
      record(wall.id, candidate)
      endpointIndex += 2
    }
    hostMap.set(candidate.id, walls)
    if (existing) level.walls[level.walls.indexOf(existing)] = walls[0]
    else level.walls.push(...walls)
  }

  // Several interpretation passes can trace one wall more than once. Merge the
  // duplicates before openings are placed so each opening keeps a single host.
  const mergeDuplicateWalls = () => {
    const wallAliases = deduplicateWalls(level, newWallIds, newWallSources, warnings)
    if (wallAliases.size)
      for (const [candidateId, walls] of hostMap) {
        const resolved = walls
          .map((wall) => {
            const target = wallAliases.get(wall.id) || wall.id
            return level.walls.find((item) => item.id === target)
          })
          .filter((wall): wall is Wall => Boolean(wall))
        if (resolved.length) hostMap.set(candidateId, resolved)
      }
  }
  mergeDuplicateWalls()

  // The provider sometimes names the wrong host wall, or splits the wall around an
  // opening into separate collinear piers. Recover those openings by bridging
  // the collinear segments either side of the traced gap before placement.
  const syntheticSupports: Wall[] = [],
    syntheticSources = new Map<string, Candidate>(),
    supportKinds = new Map<string, 'measured' | 'room-edge'>(),
    chosenIds = new Set(chosen.map((item) => item.id)),
    // Measured source segments are real evidence. They may host an opening even
    // when the interpretation left them out of its final candidate list.
    supportCandidates = [
      ...chosen.filter((item) => item.kind === 'unknown'),
      ...(input.deterministicCandidates || []).filter(
        (item) => !chosenIds.has(item.id) && (item.kind === 'wall' || item.kind === 'unknown'),
      ),
    ]
  for (const candidate of supportCandidates) {
    const points = candidate.points.map(world)
    for (let index = 0; index < points.length - 1; index++) {
      if (Math.hypot(points[index + 1].x - points[index].x, points[index + 1].z - points[index].z) < 0.001)
        continue
      const id = entityId(candidate.id, `support-${index}`)
      syntheticSources.set(id, candidate)
      supportKinds.set(id, 'measured')
      syntheticSupports.push({
        id,
        start: points[index],
        end: points[index + 1],
        thickness: candidate.thickness
          ? candidate.thickness * dimensions.width * input.calibration.metresPerPixel
          : 0.2,
        height: candidate.heightMetres || level.floorToFloorHeight || 3,
        material: 'plaster',
        kind: candidate.wallKind,
      })
    }
  }
  // A door between two labelled rooms is evidence of their shared partition even
  // when the interpretation forgot to trace it. Exterior edges are not used: a
  // single room boundary alone cannot prove a wall exists.
  for (const candidate of chosen.filter((item) => item.kind === 'room')) {
    const points = candidate.points.map(world)
    for (let index = 0; index < points.length; index++) {
      const start = points[index],
        end = points[(index + 1) % points.length]
      if (Math.hypot(end.x - start.x, end.z - start.z) < 0.05) continue
      const id = entityId(candidate.id, `edge-${index}`)
      syntheticSources.set(id, candidate)
      supportKinds.set(id, 'room-edge')
      syntheticSupports.push({
        id,
        start,
        end,
        thickness: 0.12,
        height: candidate.heightMetres || level.floorToFloorHeight || 3,
        material: 'plaster',
        kind: 'partition',
      })
    }
  }
  const openingTraces = chosen
    .filter((item) => item.kind === 'door' || item.kind === 'window' || item.kind === 'passage')
    .map((candidate) => ({ candidate, points: candidate.points.map(world) }))
    .filter((trace) => trace.points.length === 2)
  for (const { candidate, points } of openingTraces) {
    if (level.walls.some((wall) => projectOpening(wall, points))) continue
    const dx = points[1].x - points[0].x,
      dz = points[1].z - points[0].z,
      openingWidth = Math.hypot(dx, dz)
    if (openingWidth < 0.3 || openingWidth > 8) continue
    const dir = { x: dx / openingWidth, z: dz / openingWidth },
      normal = { x: -dir.z, z: dir.x },
      along = (point: Point) => (point.x - points[0].x) * dir.x + (point.z - points[0].z) * dir.z,
      across = (point: Point) => (point.x - points[0].x) * normal.x + (point.z - points[0].z) * normal.z,
      interval = (wall: Wall) => ({
        lo: Math.min(along(wall.start), along(wall.end)),
        hi: Math.max(along(wall.start), along(wall.end)),
      })
    let supports = [...level.walls, ...syntheticSupports].filter((wall) => {
      if (wall.curve) return false
      const wx = wall.end.x - wall.start.x,
        wz = wall.end.z - wall.start.z,
        length = Math.hypot(wx, wz)
      if (length < 0.05) return false
      if (Math.abs((wx * dir.x + wz * dir.z) / length) < 0.9) return false
      const tolerance = Math.max(0.16, wall.thickness / 2 + 0.08)
      if (Math.abs(across(wall.start)) > tolerance || Math.abs(across(wall.end)) > tolerance) return false
      const { lo, hi } = interval(wall)
      return hi > -30 && lo < openingWidth + 30
    })
    // Only a contiguous wall/opening cluster may be bridged. Other openings on
    // the same line connect piers across a garage front, while unrelated
    // collinear fragments in other rooms stay out of the run.
    type Interval = { lo: number; hi: number; wall?: Wall; current?: boolean }
    const intervals: Interval[] = [
      ...supports.map((wall) => ({ ...interval(wall), wall })),
      ...openingTraces
        .filter((trace) => {
          if (trace.candidate.id === candidate.id) return false
          const tx = trace.points[1].x - trace.points[0].x,
            tz = trace.points[1].z - trace.points[0].z,
            length = Math.hypot(tx, tz)
          if (length < 0.001 || Math.abs((tx * dir.x + tz * dir.z) / length) < 0.9) return false
          return Math.abs(across(trace.points[0])) <= 0.16 && Math.abs(across(trace.points[1])) <= 0.16
        })
        .map((trace) => ({
          lo: Math.min(along(trace.points[0]), along(trace.points[1])),
          hi: Math.max(along(trace.points[0]), along(trace.points[1])),
        })),
      { lo: 0, hi: openingWidth, current: true },
    ].sort((a, b) => a.lo - b.lo)
    const clusters: Interval[][] = []
    let clusterHi = Number.NEGATIVE_INFINITY
    for (const item of intervals) {
      const cluster = clusters.at(-1)
      if (cluster && item.lo <= clusterHi + 0.3) {
        cluster.push(item)
        clusterHi = Math.max(clusterHi, item.hi)
      } else {
        clusters.push([item])
        clusterHi = item.hi
      }
    }
    const cluster = clusters.find((items) => items.some((item) => item.current)),
      bridged = (cluster || []).flatMap((item) => (item.wall ? [item.wall] : []))
    if (bridged.length < 2) continue
    supports = bridged
    const runStart = Math.min(...supports.map((wall) => interval(wall).lo)),
      runEnd = Math.max(...supports.map((wall) => interval(wall).hi))
    if (runEnd - runStart > 40 || runStart > 0.15 || runEnd < openingWidth - 0.15) continue
    const host =
      level.walls.find((wall) => supports.some((support) => support.id === wall.id)) ||
      // Prefer a measured pier over an inferred room edge so the surviving wall
      // keeps its source candidate identity.
      supports.find((wall) => supportKinds.get(wall.id) === 'measured') ||
      supports[0]
    const hostedOpenings = [...level.doors, ...level.windows, ...(level.passages || [])]
      .filter((opening) => supports.some((wall) => wall.id === opening.wallId))
      .map((opening) => {
        const oldWall = supports.find((wall) => wall.id === opening.wallId)!
        return { opening, centre: atWall(oldWall, opening.offset + opening.width / 2) }
      })
    if (!level.walls.some((wall) => wall.id === host.id)) {
      level.walls.push(host)
      newWallIds.add(host.id)
      const source = syntheticSources.get(host.id)
      if (source) {
        newWallSources.set(host.id, source.id)
        record(host.id, source)
      }
    }
    host.start = { x: points[0].x + dir.x * runStart, z: points[0].z + dir.z * runStart }
    host.end = { x: points[0].x + dir.x * runEnd, z: points[0].z + dir.z * runEnd }
    for (const { opening, centre } of hostedOpenings) {
      const projected = nearestWallOffset(host, centre)
      opening.wallId = host.id
      opening.offset = Math.max(
        0.05,
        Math.min(projected.offset - opening.width / 2, wallLength(host) - opening.width - 0.05),
      )
    }
    const removed = supports.filter((wall) => wall.id !== host.id)
    level.walls = level.walls.filter((wall) => wall.id === host.id || !removed.some((item) => item.id === wall.id))
    for (const wall of removed) {
      newWallIds.delete(wall.id)
      for (const [candidateId, walls] of hostMap) {
        const resolved = walls.map((item) => (item.id === wall.id ? host : item))
        if (resolved.some((item, index) => item !== walls[index])) hostMap.set(candidateId, resolved)
      }
    }
    warnings.push(
      `Opening ${candidate.id}: bridged ${supports.length} collinear wall segments to host the gap on ${host.id}. Review before applying.`,
    )
  }
  mergeDuplicateWalls()

  for (const candidate of chosen.filter(
    (candidate) => candidate.kind !== 'wall' && candidate.kind !== 'furniture',
  )) {
    if (candidate.kind === 'void' || candidate.kind === 'architectural-boundary') continue
    const points = candidate.points.map(world),
      id = candidate.targetId || entityId(candidate.id)
    if (candidate.targetId) {
      const collection =
        candidate.kind === 'door'
          ? level.doors
          : candidate.kind === 'window'
            ? level.windows
            : candidate.kind === 'passage'
              ? level.passages
              : candidate.kind === 'room'
                ? level.rooms
                : candidate.kind === 'column'
                  ? level.columns
                  : undefined
      if (!collection?.some((item) => item.id === candidate.targetId))
        throw new ApiError(
          422,
          'INVALID_TARGET',
          'Correction does not reference an existing entity of this kind',
        )
    }
    record(id, candidate)
    if (candidate.kind === 'unknown' || candidate.kind === 'stair') {
      if (candidate.kind === 'stair' && points.length >= 3) {
        // Tread lines inside a recognised stair footprint are stair geometry, not
        // structural walls. Keep the editable stair guide instead of erecting a
        // stack of thin parallel walls through the circulation space.
        const treadWalls = level.walls.filter(
          (wall) =>
            newWallIds.has(wall.id) &&
            !wall.curve &&
            [wall.start, wall.end].every((point) => pointInPolygon(point, points)) &&
            ![...level.doors, ...level.windows, ...(level.passages || [])].some(
              (opening) => opening.wallId === wall.id,
            ),
        )
        if (treadWalls.length) {
          const ids = new Set(treadWalls.map((wall) => wall.id))
          level.walls = level.walls.filter((wall) => !ids.has(wall.id))
          for (const id of ids) {
            newWallIds.delete(id)
            for (const [candidateId, walls] of hostMap) {
              const remaining = walls.filter((wall) => !ids.has(wall.id))
              if (walls.length && !remaining.length) stairTreadCandidates.add(candidateId)
              hostMap.set(candidateId, remaining)
            }
          }
          warnings.push(
            `Stair ${candidate.id}: ${treadWalls.length} tread lines inside the stair footprint were kept as stair geometry, not walls.`,
          )
        }
        level.stairGuides ||= []
        level.stairGuides.push({
          id,
          polygon: points,
          treadCount: candidate.treadCount,
          evidence: candidate.evidence,
        })
        continue
      }
      warnings.push(
        `Skipping ${candidate.kind} ${candidate.id}: requires explicit domain edits; not rendered in preview.`,
      )
      continue
    }
    if (candidate.kind === 'door' || candidate.kind === 'window' || candidate.kind === 'passage') {
      // appendOpening resolves the declared host first, then the wall the gap
      // actually lies on. A stale or wrong wall id must not delete the opening.
      appendOpening(level, candidate, points, hostMap, id, warnings)
    } else if (candidate.kind === 'room') {
      // Rooms are placed after every wall is known: a labelled polygon can only
      // be compared with the traced partitions once the full network exists.
      roomCandidates.push({ candidate, points, id })
    } else if (candidate.kind === 'column') {
      const xs = points.map((point) => point.x),
        zs = points.map((point) => point.z)
      const width = Math.max(...xs) - Math.min(...xs),
        depth = Math.max(...zs) - Math.min(...zs)
      const position = {
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        z: (Math.min(...zs) + Math.max(...zs)) / 2,
      }
      level.columns ||= []
      const existing = level.columns.find((column) => column.id === id)
      const column = {
        material: 'concrete' as const,
        ...existing,
        id,
        position,
        width,
        depth,
        diameter: Math.min(width, depth),
        shape: candidate.columnShape || existing?.shape || ('rectangular' as const),
        height: candidate.heightMetres || existing?.height || 3,
      }
      if (existing) level.columns[level.columns.indexOf(existing)] = column
      else level.columns.push(column)
    }
  }
  const derivedSpaces = enclosedSpaces(level.walls)
  const placeRoom = (candidate: Candidate, id: string, polygon: Point[], name?: string) => {
    record(id, candidate)
    const existing = level.rooms.find((room) => room.id === id),
      room = {
        material:
          candidate.roomCategory === 'basketball-court' ? ('timber' as const) : roomFinish(candidate.label),
        ...existing,
        id,
        name: name || candidate.label || existing?.name || 'Reviewed space',
        polygon,
        ...(candidate.roomCategory
          ? { category: candidate.roomCategory }
          : /garage/i.test(candidate.label || '')
            ? { category: 'garage' }
            : {}),
      }
    if (existing) level.rooms[level.rooms.indexOf(existing)] = room
    else level.rooms.push(room)
  }
  for (const { candidate, points, id } of roomCandidates) {
    const crossed = level.walls.filter(
      (wall) => newWallIds.has(wall.id) && roomContainsInteriorWall(points, wall),
    )
    if (!crossed.length) {
      placeRoom(candidate, id, points)
      continue
    }
    const source = newWallSources.get(crossed[0].id) || crossed[0].id,
      contained = derivedSpaces.filter((space) => pointInPolygon(polygonCentroid(space), points)),
      candidateArea = Math.abs(polygonArea(points)),
      containedArea = contained.reduce((sum, space) => sum + Math.abs(polygonArea(space)), 0)
    // An enclosed sliver inside a partial wall network is not a substitute for a
    // large labelled room. Derived spaces must cover most of the candidate.
    if (contained.length >= 2 && containedArea >= candidateArea * 0.6) {
      warnings.push(
        `Room ${candidate.id}: its polygon spans interior wall ${source}; replaced by ${contained.length} enclosed spaces from the traced walls.`,
      )
      contained.forEach((space, index) =>
        placeRoom(
          candidate,
          index === 0 ? id : entityId(`${candidate.id}-space-${index}`),
          space,
          `${candidate.label || 'Reviewed space'} ${index + 1}`,
        ),
      )
      continue
    }
    if (contained.length === 1 && Math.abs(polygonArea(contained[0])) >= candidateArea * 0.5) {
      warnings.push(
        `Room ${candidate.id}: its polygon spans interior wall ${source}; fitted to the enclosed space bounded by the traced walls. Review before applying.`,
      )
      placeRoom(candidate, id, contained[0])
      continue
    }
    // The traced walls do not close a room here. Trim the labelled polygon to
    // the wall it overhangs rather than dropping the space or leaving two rooms
    // occupying the same floor area.
    const centre = polygonCentroid(points)
    let clipped = points
    for (const wall of crossed) {
      if (wall.curve) continue
      clipped = clipPolygonToWall(clipped, wall, centre)
      if (clipped.length < 3) break
    }
    const originalArea = Math.abs(polygonArea(points)),
      clippedArea = Math.abs(polygonArea(clipped))
    if (clipped.length >= 3 && clippedArea >= Math.max(0.5, originalArea * 0.2)) {
      warnings.push(
        `Room ${candidate.id}: its polygon spans interior wall ${source}; trimmed to the wall boundary. Review before applying.`,
      )
      placeRoom(candidate, id, clipped)
      continue
    }
    warnings.push(
      `Room ${candidate.id}: its polygon spans interior wall ${source}; no enclosed space could be established, so the source polygon is retained for review.`,
    )
    placeRoom(candidate, id, points)
  }
  removeProposal(document, level, candidates)
  deduplicateRooms(
    level,
    warnings,
    new Map(
      chosen
        .filter((candidate) => candidate.kind === 'room')
        .map((candidate) => [candidate.targetId || entityId(candidate.id), candidate.id]),
    ),
  )
  deduplicateSlabs(level, warnings)
  if (level.stairGuides?.length) {
    const kept: NonNullable<Level['stairGuides']> = []
    level.stairGuides = level.stairGuides.filter((guide) => {
      const duplicate = kept.find((item) => polygonsEquivalent(item.polygon, guide.polygon, 0.12))
      if (duplicate) {
        warnings.push(
          `Duplicate stair guide ${guide.id} merged into ${duplicate.id}; one stair footprint is retained.`,
        )
        return false
      }
      kept.push(guide)
      return true
    })
  }
  if (!level.rooms.length && chosen.some((candidate) => candidate.kind === 'wall'))
    level.rooms = derivedSpaces.map((polygon, index) => ({
      id: entityId(`derived-room-${index}`),
      name: `Space ${index + 1}`,
      polygon,
      material: 'tile',
    }))
  if (chosen.length && !level.slabs?.length && level.rooms.length)
    level.slabs = level.rooms.map((room, index) => ({
      ...newSlab(room.polygon, level.slabThickness),
      id: entityId(`derived-slab-${index}`),
    }))
  // Furniture is placed only after rooms and slabs exist, so containment sees the
  // geometry derived from the walls instead of an empty level. A valid source
  // detection is kept for review even when no room polygon could be derived.
  for (const candidate of chosen.filter((item) => item.kind === 'furniture')) {
    const points = candidate.points.map(world),
      id = candidate.targetId || entityId(candidate.id)
    if (points.length < 3) {
      warnings.push(
        `Skipping furniture ${candidate.id}: needs at least three footprint points, got ${points.length}.`,
      )
      continue
    }
    const type = furnitureTypes.find((item) => item === candidate.furnitureType)
    if (!type || type === 'unknown') {
      warnings.push(
        `Skipping furniture ${candidate.id}: unknown furniture type '${candidate.furnitureType}'.`,
      )
      continue
    }
    const existing = level.furniture?.find((item) => item.id === id),
      furniture = {
        ...existing,
        id,
        type,
        levelId: level.id,
        ...candidateFurniture(candidate, points, type),
        sourceDetectionId: `${analysisId}:${candidate.id}`,
      },
      validation = furnitureIssues(furniture, level)
    // The whole oriented footprint must be supported. A centroid inside a room
    // is not enough: furniture that hangs through a wall or off a slab is junk.
    if (validation.issues.length) {
      warnings.push(`Skipping furniture ${candidate.id}: ${validation.issues.join('; ')}.`)
      continue
    }
    record(id, candidate)
    level.furniture ||= []
    if (validation.roomId) furniture.roomId = validation.roomId
    if (existing) level.furniture[level.furniture.indexOf(existing)] = furniture
    else level.furniture.push(furniture)
  }
  acceptCirculation(document, level, chosen, world, entityId)
  const skipped = chosen
    .filter(
      (candidate) =>
        candidate.kind === 'wall' &&
        !hostMap.get(candidate.id)?.length &&
        !stairTreadCandidates.has(candidate.id),
    )
    .map((candidate) => ({
      id: candidate.id,
      kind: candidate.kind,
      reason: 'The wall candidate did not produce a valid domain wall segment.',
    }))
  // Interpretation accepts measured geometry. Roof design remains a separate user choice.
  return { document, warnings, skipped }
}
function appendOpening(
  level: Level,
  candidate: Candidate,
  points: Point[],
  hosts: Map<string, Wall[]>,
  id: string,
  warnings: string[],
) {
  if (points.length !== 2 || !candidate.wallId) {
    warnings.push(
      `Skipping ${candidate.kind} ${candidate.id}: an opening needs two points and a reviewed host wall.`,
    )
    return
  }
  const walls = hosts.get(candidate.wallId) || level.walls.filter((wall) => wall.id === candidate.wallId)
  let wall = walls.find((item) => projectOpening(item, points))
  if (!wall) {
    // The interpretation can name the wrong wall id even when the traced gap is
    // accurate. Prefer the wall the gap actually lies on over dropping it.
    const geometric = level.walls.find((item) => !walls.includes(item) && projectOpening(item, points))
    if (geometric) {
      warnings.push(
        `Opening ${candidate.id}: attached to wall ${geometric.id} from its gap points instead of declared host ${candidate.wallId}.`,
      )
      wall = geometric
    }
  }
  if (!wall) {
    // The provider may return door leaf/swing points instead of the gap on the host wall.
    const hostWall = walls[0]
    if (!hostWall) {
      warnings.push(`Skipping ${candidate.kind} ${candidate.id}: host wall ${candidate.wallId} was not found.`)
      return
    }
    const projected = points.map((point) => nearestWallOffset(hostWall, point)),
      wallLen = wallLength(hostWall),
      sourceLength = Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z),
      tolerance = Math.max(0.08, hostWall.thickness / 2 + 0.05),
      wallDx = hostWall.end.x - hostWall.start.x,
      wallDz = hostWall.end.z - hostWall.start.z,
      alignment =
        hostWall.curve || sourceLength < 0.001
          ? 1
          : Math.abs(
              (wallDx * (points[1].x - points[0].x) + wallDz * (points[1].z - points[0].z)) /
                Math.max(0.00001, Math.hypot(wallDx, wallDz) * sourceLength),
            ),
      offsets = projected.map((point) => point.offset),
      minOffset = Math.max(0, Math.min(...offsets)),
      maxOffset = Math.min(wallLen, Math.max(...offsets)),
      width = maxOffset - minOffset,
      maxDistance = Math.max(...projected.map((point) => point.distance))
    if (width < 0.3 || width > 8 || alignment < 0.8) {
      warnings.push(
        `Skipping ${candidate.kind} ${candidate.id}: its points are not a supported gap along host wall ${hostWall.id}.`,
      )
      return
    }
    if (maxDistance > tolerance) {
      // The declared host is straight, parallel to the traced gap and spans its
      // whole width, but the points were drawn off the wall (a window placed
      // beside its elevation, a door leaf inside the room). Snap to the declared
      // host instead of losing the opening; anything further away stays skipped.
      if (alignment < 0.9 || maxDistance > 2) {
        warnings.push(
          `Skipping ${candidate.kind} ${candidate.id}: its points are not a supported gap along host wall ${hostWall.id}.`,
        )
        return
      }
      warnings.push(
        `Opening ${candidate.id}: points snapped to declared host wall ${hostWall.id} (off-wall distance ${maxDistance.toFixed(2)}m, offset ${minOffset.toFixed(2)}m, width ${width.toFixed(2)}m). Review before applying.`,
      )
      insertOpening(level, candidate, hostWall, minOffset, width, id, warnings)
      return
    }
    warnings.push(
      `Opening ${candidate.id}: points corrected to host wall ${hostWall.id} gap (offset ${minOffset.toFixed(2)}m, width ${width.toFixed(2)}m). Review before applying.`,
    )
    insertOpening(level, candidate, hostWall, minOffset, width, id, warnings)
    return
  }
  const projected = projectOpening(wall, points)!
  if (projected.width < 0.3 || projected.width > 8) {
    warnings.push(
      `Skipping ${candidate.kind} ${candidate.id}: the opening width ${projected.width.toFixed(2)}m is not plausible.`,
    )
    return
  }
  insertOpening(level, candidate, wall, projected.offset, projected.width, id, warnings)
}

/**
 * Every opening is checked against the same rules the editor enforces: fits its
 * host, stays inside the wall height and never overlaps another opening. A gap
 * traced edge-to-edge is fitted inside the jamb with a review warning; anything
 * genuinely impossible is skipped instead of becoming invalid geometry.
 */
function insertOpening(
  level: Level,
  candidate: Candidate,
  wall: Wall,
  offset: number,
  width: number,
  id: string,
  warnings: string[],
) {
  const length = wallLength(wall),
    maxWidth = Math.max(0.3, length - 0.1),
    fittedWidth = Math.min(width, maxWidth),
    fittedOffset = Math.max(0.05, Math.min(offset, Math.max(0.05, length - fittedWidth - 0.05)))
  let opening: HostedOpening
  if (candidate.kind === 'passage') {
    level.passages ||= []
    const existing = level.passages.find((item) => item.id === id)
    opening = {
      ...existing,
      id,
      wallId: wall.id,
      offset: fittedOffset,
      width: fittedWidth,
      height: candidate.heightMetres || existing?.height || 2.2,
    }
  } else if (candidate.kind === 'door') {
    const existing = level.doors.find((item) => item.id === id),
      // A wide traced garage/gate opening is a sectional door, not a single
      // swing leaf. Narrow doors keep the interpreted or default style.
      sectional =
        candidate.doorStyle === 'sectional' ||
        (!candidate.doorStyle && !existing?.style && fittedWidth >= 2.2)
    opening = {
      ...existing,
      id,
      wallId: wall.id,
      offset: fittedOffset,
      width: fittedWidth,
      height: candidate.heightMetres || existing?.height || (sectional ? 2.4 : 2.1),
      hinge: candidate.hinge || existing?.hinge || 'left',
      style: candidate.doorStyle || existing?.style || (sectional ? 'sectional' : 'panel'),
      ...(sectional ? { material: 'metal' as const } : {}),
      leafStyle: candidate.doorLeafStyle || existing?.leafStyle,
      swing: candidate.swing || existing?.swing,
    }
  } else if (candidate.kind === 'window') {
    const existing = level.windows.find((item) => item.id === id)
    opening = {
      ...existing,
      ...candidate.windowConstruction,
      id,
      wallId: wall.id,
      offset: fittedOffset,
      width: fittedWidth,
      height: candidate.heightMetres || existing?.height || 1.2,
      sill: candidate.sillMetres ?? existing?.sill ?? 0.8,
      type: candidate.windowType || existing?.type,
    }
  } else return
  if (fittedWidth !== width || fittedOffset !== offset)
    warnings.push(
      `Opening ${candidate.id}: fitted inside host wall ${wall.id} (offset ${fittedOffset.toFixed(2)}m, width ${fittedWidth.toFixed(2)}m). Review before applying.`,
    )
  const issue = validateOpening(level, opening)
  if (issue) {
    warnings.push(`Skipping ${candidate.kind} ${candidate.id}: ${issue}`)
    return
  }
  if (candidate.kind === 'passage') upsert(level.passages!, opening as Passage)
  else if (candidate.kind === 'door') upsert(level.doors, opening as Door)
  else upsert(level.windows, opening as WindowUnit)
}

function upsert<T extends { id: string }>(items: T[], next: T) {
  const index = items.findIndex((item) => item.id === next.id)
  if (index < 0) items.push(next)
  else items[index] = next
}