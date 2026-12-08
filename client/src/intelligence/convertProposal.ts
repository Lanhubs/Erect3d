import type { Candidate, AnalysisInput } from '../../../api/src/contracts/analysis'
import type { Level, Project, Point } from '../domain/types'
import type { Wall } from '../domain/types'
import { furnitureTypes } from '../furniture/types'
import { ProposalError as ApiError } from './errors'
import { projectOpening } from '../geometry/openingProjection'
import { nearestWallOffset, wallLength } from '../geometry/math'
import { constructionAssumptions } from './constructionAssumptions'
import { candidateFurniture } from './candidateFurniture'
import { roomFinish } from './roomFinish'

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
 * Snap wall endpoints that are within `tolerance` metres of each other to the same
 * coordinate. Qwen's normalized coordinates, when converted to world metres, often
 * have endpoints that are close but not exact at corners. Without snapping,
 * `enclosedSpaces` cannot form closed rooms because walls don't meet at junctions.
 */
function snapWallEndpoints(walls: { start: Point; end: Point }[], tolerance = 0.08) {
  const allEndpoints: Point[] = []
  for (const wall of walls) {
    allEndpoints.push(wall.start, wall.end)
  }
  // Union-find: cluster endpoints within tolerance
  const parent = Array.from({ length: allEndpoints.length }, (_, i) => i)
  const find = (x: number) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]
      x = parent[x]
    }
    return x
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[ra] = rb
  }
  for (let i = 0; i < allEndpoints.length; i++)
    for (let j = i + 1; j < allEndpoints.length; j++) {
      const d = Math.hypot(
        allEndpoints[j].x - allEndpoints[i].x,
        allEndpoints[j].z - allEndpoints[i].z,
      )
      if (d <= tolerance) union(i, j)
    }
  // Compute centroid per cluster
  const clusters = new Map<number, Point[]>()
  for (let i = 0; i < allEndpoints.length; i++) {
    const root = find(i)
    const list = clusters.get(root) || []
    list.push(allEndpoints[i])
    clusters.set(root, list)
  }
  const centroids = new Map<number, Point>()
  for (const [root, pts] of clusters) {
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
    const cz = pts.reduce((s, p) => s + p.z, 0) / pts.length
    centroids.set(root, { x: cx, z: cz })
  }
  // Map each endpoint index to its cluster centroid
  const snapped = new Map<number, Point>()
  for (let i = 0; i < allEndpoints.length; i++) snapped.set(i, centroids.get(find(i))!)
  return snapped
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
  const warnings: string[] = []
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

  // ---- Pass 1: convert wall points to world coordinates and collect endpoints ----
  const wallEndpoints: { start: Point; end: Point }[] = []
  const wallCandidates: Array<{
    candidate: any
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
      const wall: Wall = {
        material: 'plaster',
        ...existing,
        id: existing?.id || entityId(candidate.id, String(index)),
        start: snapped.get(endpointIndex)!,
        end: snapped.get(endpointIndex + 1)!,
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
      record(wall.id, candidate)
      endpointIndex += 2
    }
    hostMap.set(candidate.id, walls)
    if (existing) level.walls[level.walls.indexOf(existing)] = walls[0]
    else level.walls.push(...walls)
  }
  for (const candidate of chosen.filter((candidate) => candidate.kind !== 'wall')) {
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
      appendOpening(level, candidate, points, hostMap, id, warnings)
    } else if (candidate.kind === 'room') {
      const existing = level.rooms.find((room) => room.id === id)
      const room = {
        material:
          candidate.roomCategory === 'basketball-court' ? ('timber' as const) : roomFinish(candidate.label),
        ...existing,
        id,
        name: candidate.label || existing?.name || 'Reviewed space',
        polygon: points,
        ...(candidate.roomCategory ? { category: candidate.roomCategory } : {}),
      }
      if (existing) level.rooms[level.rooms.indexOf(existing)] = room
      else level.rooms.push(room)
    } else if (candidate.kind === 'column' || candidate.kind === 'furniture') {
      const xs = points.map((point) => point.x),
        zs = points.map((point) => point.z)
      const width = Math.max(...xs) - Math.min(...xs),
        depth = Math.max(...zs) - Math.min(...zs)
      const position = {
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        z: (Math.min(...zs) + Math.max(...zs)) / 2,
      }
      if (candidate.kind === 'column') {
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
      } else {
        const type = furnitureTypes.find((type) => type === candidate.furnitureType)
        if (!type || type === 'unknown') {
          warnings.push(
            `Skipping furniture ${candidate.id}: unknown furniture type '${candidate.furnitureType}'.`,
          )
          continue
        }
        level.furniture ||= []
        level.furniture.push({
          id,
          type,
          levelId: level.id,
          ...candidateFurniture(candidate, points, type),
          sourceDetectionId: `${analysisId}:${candidate.id}`,
        })
      }
    }
  }
  removeProposal(document, level, candidates)
  if (!level.rooms.length && chosen.some((candidate) => candidate.kind === 'wall'))
    level.rooms = enclosedSpaces(level.walls).map((polygon, index) => ({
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
  acceptCirculation(document, level, chosen, world, entityId)
  // Interpretation accepts measured geometry. Roof design remains a separate user choice.
  return { document, warnings }
}
function appendOpening(
  level: Level,
  candidate: Candidate,
  points: Point[],
  hosts: Map<string, Wall[]>,
  id: string,
  warnings: string[],
) {
  if (points.length !== 2 || !candidate.wallId)
    throw new ApiError(
      422,
      'INVALID_HOST',
      `Review ${candidate.id}: opening needs two points and a reviewed host wall`,
    )
  const walls = hosts.get(candidate.wallId) || level.walls.filter((wall) => wall.id === candidate.wallId)
  const wall = walls.find((wall) => projectOpening(wall, points))
  if (!wall) {
    // Auto-correct: Qwen may return door leaf/swing points instead of host-wall gap points.
    // Project each point onto the nearest point on the host wall line so the opening is always valid.
    const hostWall = walls[0]
    if (!hostWall)
      throw new ApiError(
        422,
        'INVALID_HOST',
        `Review ${candidate.id}: host wall ${candidate.wallId} not found`,
      )
    const projected = points.map((point) => nearestWallOffset(hostWall, point))
    const offsets = projected.map((p) => p.offset)
    const wallLen = wallLength(hostWall)
    // Clamp minOffset to leave room for minimum width, and clamp maxOffset
    // to not exceed wall length. Guarantees minOffset + width <= wallLen.
    const minOffset = Math.max(0, Math.min(wallLen - 0.05, Math.min(...offsets)))
    const maxOffset = Math.min(wallLen, Math.max(minOffset + 0.05, Math.max(...offsets)))
    const width = maxOffset - minOffset
    console.warn(
      `[convertProposal] INVALID_HOST auto-correct: opening ${candidate.id} (${candidate.kind}) points corrected to host wall ${hostWall.id} gap (offset ${minOffset.toFixed(2)}m, width ${width.toFixed(2)}m). Review before applying.`,
    )
    warnings.push(
      `Opening ${candidate.id}: points corrected to host wall ${hostWall.id} gap (offset ${minOffset.toFixed(2)}m, width ${width.toFixed(2)}m). Review before applying.`,
    )
    if (candidate.kind === 'passage') {
      level.passages ||= []
      const existing = level.passages.find((item) => item.id === id)
      upsert(level.passages, {
        ...existing,
        id,
        wallId: hostWall.id,
        offset: minOffset,
        width,
        height: candidate.heightMetres || existing?.height || 2.2,
      })
    } else if (candidate.kind === 'door') {
      const existing = level.doors.find((item) => item.id === id)
      upsert(level.doors, {
        ...existing,
        id,
        wallId: hostWall.id,
        offset: minOffset,
        width,
        height: candidate.heightMetres || existing?.height || 2.1,
        hinge: candidate.hinge || existing?.hinge || 'left',
        style: candidate.doorStyle || existing?.style || 'panel',
        ...(candidate.doorStyle === 'sectional' ? { material: 'metal' as const } : {}),
        leafStyle: candidate.doorLeafStyle || existing?.leafStyle,
        swing: candidate.swing || existing?.swing,
      })
    } else {
      const existing = level.windows.find((item) => item.id === id)
      upsert(level.windows, {
        ...existing,
        ...candidate.windowConstruction,
        id,
        wallId: hostWall.id,
        offset: minOffset,
        width,
        height: candidate.heightMetres || existing?.height || 1.2,
        sill: candidate.sillMetres ?? existing?.sill ?? 0.8,
        type: candidate.windowType || existing?.type,
      })
    }
    return
  }
  const { offset, width } = projectOpening(wall, points)!,
    opposite = offset
  if (candidate.kind === 'passage') {
    level.passages ||= []
    const existing = level.passages.find((item) => item.id === id)
    upsert(level.passages, {
      ...existing,
      id,
      wallId: wall.id,
      offset: Math.min(offset, opposite),
      width,
      height: candidate.heightMetres || existing?.height || 2.2,
    })
  } else if (candidate.kind === 'door') {
    const existing = level.doors.find((item) => item.id === id)
    upsert(level.doors, {
      ...existing,
      id,
      wallId: wall.id,
      offset: Math.min(offset, opposite),
      width,
      height: candidate.heightMetres || existing?.height || 2.1,
      hinge: candidate.hinge || existing?.hinge || 'left',
      style: candidate.doorStyle || existing?.style || 'panel',
      ...(candidate.doorStyle === 'sectional' ? { material: 'metal' as const } : {}),
      leafStyle: candidate.doorLeafStyle || existing?.leafStyle,
      swing: candidate.swing || existing?.swing,
    })
  } else {
    const existing = level.windows.find((item) => item.id === id)
    upsert(level.windows, {
      ...existing,
      ...candidate.windowConstruction,
      id,
      wallId: wall.id,
      offset: Math.min(offset, opposite),
      width,
      height: candidate.heightMetres || existing?.height || 1.2,
      sill: candidate.sillMetres ?? existing?.sill ?? 0.8,
      type: candidate.windowType || existing?.type,
    })
  }
}
function upsert<T extends { id: string }>(items: T[], next: T) {
  const index = items.findIndex((item) => item.id === next.id)
  if (index < 0) items.push(next)
  else items[index] = next
}
