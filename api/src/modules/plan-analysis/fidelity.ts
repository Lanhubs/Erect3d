import type { Candidate } from '../../contracts/analysis'
import type { Project } from '../../contracts/project'
import type { ImageScale } from '../ai/candidateChecks'
import { sameWallBand } from '../ai/wall-band'
import { polygonOverlapDepth } from '../../../../client/src/furniture/validation'
import { wallLength } from '../../../../client/src/geometry/math'

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y)

export function duplicateWallCandidates(candidates: Candidate[], scale?: ImageScale) {
  const walls = candidates.filter((candidate) => candidate.kind === 'wall')
  const parent = walls.map((_, index) => index)
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index])))
  let duplicates = 0
  for (let i = 0; i < walls.length; i++)
    for (let j = i + 1; j < walls.length; j++) {
      const a = walls[i], b = walls[j]
      const nearEndpoints =
        a.points.length === 2 && b.points.length === 2 &&
        Math.min(
          distance(a.points[0], b.points[0]) + distance(a.points[1], b.points[1]),
          distance(a.points[0], b.points[1]) + distance(a.points[1], b.points[0]),
        ) < 0.003
      if ((sameWallBand(a, b, scale) || nearEndpoints) && find(i) !== find(j)) {
        parent[find(j)] = find(i)
        duplicates++
      }
    }
  return duplicates
}

export function evaluateReconstruction({
  source,
  project,
  levelId,
  scale,
  usage,
  elapsedMs,
  pricing,
}: {
  source: Candidate[]
  project: Project
  levelId: string
  scale?: ImageScale
  usage?: { promptTokens?: number; outputTokens?: number; totalTokens?: number }
  elapsedMs?: number
  pricing?: { promptPerToken: number; outputPerToken: number }
}) {
  const level = project.buildings.flatMap((building) => building.levels).find((item) => item.id === levelId)
  if (!level) throw new Error(`Unknown level ${levelId}`)
  const sourceWalls = source.filter((candidate) => candidate.kind === 'wall'),
    sourceIds = new Set(sourceWalls.map((candidate) => candidate.id)),
    interpretation = Object.entries(project.interpretation || {}),
    mappedIds = new Set(
      interpretation
        .map(([, record]) => record.candidateId)
        .filter((id): id is string => Boolean(id)),
    ),
    matchedIds = new Set([...sourceIds].filter((id) => mappedIds.has(id))),
    // A duplicate source trace merged into a matched wall still counts as recall:
    // the geometry exists, and the duplicate is reported separately.
    aliasMatchedIds = new Set(
      sourceWalls
        .filter((candidate) => !matchedIds.has(candidate.id))
        .filter((candidate) =>
          sourceWalls.some(
            (other) => other.id !== candidate.id && matchedIds.has(other.id) && sameWallBand(candidate, other, scale),
          ),
        )
        .map((candidate) => candidate.id),
    ),
    missingWallIds = sourceWalls
      .filter((candidate) => !matchedIds.has(candidate.id) && !aliasMatchedIds.has(candidate.id))
      .map((candidate) => candidate.id),
    // Interpretation records are keyed by compiled entity id, so split walls at
    // canonical intersections are all credited to their source candidate.
    interpretedWallIds = new Set(
      interpretation
        .filter(([, record]) => record.candidateId && sourceIds.has(record.candidateId))
        .map(([id]) => id),
    ),
    unmatchedCompiledWalls = level.walls.filter((wall) => !interpretedWallIds.has(wall.id)).length,
    openingHostIssues: string[] = []

  for (const opening of [...level.doors, ...level.windows, ...(level.passages || [])]) {
    const host = level.walls.find((wall) => wall.id === opening.wallId)
    if (!host) openingHostIssues.push(`${opening.id}: missing host ${opening.wallId}`)
    else {
      const length = wallLength(host)
      if (opening.offset < 0 || opening.offset + opening.width > length + 0.001)
        openingHostIssues.push(`${opening.id}: opening exceeds host span`)
      if (opening.width < 0.3 || opening.width > 8)
        openingHostIssues.push(`${opening.id}: implausible width`)
    }
  }

  const roomClosureIssues = level.rooms
    .filter((room) => {
      if (room.polygon.length < 3) return true
      const area = Math.abs(
        room.polygon.reduce((sum, point, index) => {
          const next = room.polygon[(index + 1) % room.polygon.length]
          return sum + point.x * next.z - next.x * point.z
        }, 0) / 2,
      )
      return area < 0.001
    })
    .map((room) => room.id)
  let roomOverlapCount = 0
  for (let i = 0; i < level.rooms.length; i++)
    for (let j = i + 1; j < level.rooms.length; j++)
      if (polygonOverlapDepth(level.rooms[i].polygon, level.rooms[j].polygon) > 0.01) roomOverlapCount++

  return {
    sourceWallCandidates: sourceWalls.length,
    compiledWallSegments: level.walls.length,
    matchedWallCandidates: matchedIds.size,
    missingWallIds,
    unmatchedCompiledWalls,
    duplicateWallCandidates: duplicateWallCandidates(source, scale),
    wallCandidateRecall: sourceWalls.length
      ? (matchedIds.size + aliasMatchedIds.size) / sourceWalls.length
      : 1,
    wallSegmentPrecision: level.walls.length
      ? (level.walls.length - unmatchedCompiledWalls) / level.walls.length
      : sourceWalls.length
        ? 0
        : 1,
    roomClosureIssues,
    roomOverlapCount,
    openingHostIssues,
    roomCount: level.rooms.length,
    slabCount: level.slabs?.length || 0,
    roofSectionCount: project.buildings.flatMap((building) => building.roofSections || []).length,
    furnitureCount: level.furniture?.length || 0,
    usage: {
      promptTokens: usage?.promptTokens || 0,
      outputTokens: usage?.outputTokens || 0,
      totalTokens: usage?.totalTokens || 0,
      elapsedMs,
      estimatedCost: pricing
        ? (usage?.promptTokens || 0) * pricing.promptPerToken +
          (usage?.outputTokens || 0) * pricing.outputPerToken
        : undefined,
    },
  }
}
