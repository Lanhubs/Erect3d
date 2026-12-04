import type { Candidate, Intelligence } from '../../contracts/analysis'
import { containsPoint } from '../../../../client/src/geometry/polygons'

/** The prefix that marks a conflict this check found. */
export const vectorConflictPrefix = 'vx_c_'

/** How close two lines must lie to describe the same wall, in normalised image units. */
const coincideTolerance = 0.005
/** How far an opening may sit from a drawn band and still read as hosted by it. */
const hostTolerance = 0.02
/** How far a room polygon may sit outside the declared footprint. */
const footprintTolerance = 0.01
/** The conflicts one reading may carry. */
const maximumConflicts = 20

export type VectorConflictCode =
  | 'VECTOR_HOST_MISSING'
  | 'VECTOR_HOST_ABSENT'
  | 'VECTOR_ROOM_OUTSIDE'
  | 'VECTOR_WALL_DROPPED'
  | 'VECTOR_WALL_DUPLICATE'

export type VectorConflict = {
  id: string
  code: VectorConflictCode
  candidateId?: string
  question: string
  chosen: string
  reason: string
}

export type VectorReading = {
  /** The elements the reading keeps. */
  reading: Candidate[]
  /** The exact geometry the drawing stated. */
  manifest: Candidate[]
  /** The ids the reading contains, including elements absorbed into another wall. */
  present: Set<string>
  /** The walls an opening may name, including the walls of the current model. */
  hosts: Set<string>
  /** The recorded decisions, so a deliberate rejection is not a silent discard. */
  dispositions: { candidateId: string; decision: string; reason: string }[]
  /** The footprint the reading declared. */
  footprint?: { x: number; y: number }[]
}

type Point = { x: number; y: number }

const segmentDistance = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

const polylineDistance = (p: Point, points: Point[]) =>
  points.length < 2
    ? points.length
      ? Math.hypot(p.x - points[0].x, p.y - points[0].y)
      : Infinity
    : Math.min(...points.slice(1).map((b, index) => segmentDistance(p, points[index], b)))

/** A traced line runs along a stated band when every one of its points sits on that band. */
const liesAlong = (traced: Candidate, band: Candidate) =>
  traced.points.length >= 2 &&
  band.points.length >= 2 &&
  traced.points.every((p) => polylineDistance(p, band.points) <= coincideTolerance)

const withinFootprint = (point: Point, ring: Point[]) => {
  const asZ = (p: Point) => ({ x: p.x, z: p.y })
  if (containsPoint(ring.map(asZ), asZ(point))) return true
  return ring.some(
    (a, index) => segmentDistance(point, a, ring[(index + 1) % ring.length]) <= footprintTolerance,
  )
}

/**
 * The conflicts between the reading and the geometry the drawing stated. Each one is a question the
 * drawing answers only partly, so it is recorded rather than resolved silently.
 */
export function vectorConflicts(context: VectorReading): VectorConflict[] {
  const { reading, manifest, present, hosts, dispositions, footprint } = context
  const conflicts: VectorConflict[] = []
  const bands = manifest.filter((item) => item.kind === 'wall')
  const rejected = new Set(
    dispositions.filter((item) => item.decision === 'reject' && item.reason).map((item) => item.candidateId),
  )
  for (const opening of reading.filter((item) => ['door', 'window', 'passage'].includes(item.kind))) {
    if (opening.wallId && !hosts.has(opening.wallId))
      conflicts.push({
        id: `${vectorConflictPrefix}host_${opening.id}`,
        code: 'VECTOR_HOST_MISSING',
        candidateId: opening.id,
        question: `Which wall hosts ${opening.id}?`,
        chosen: 'the opening keeps the position the drawing states and waits for a host',
        reason: `the reading names ${opening.wallId} as its host, but that wall is not part of the reading`,
      })
    else if (
      !opening.wallId &&
      opening.points[0] &&
      bands.some((band) => polylineDistance(opening.points[0], band.points) <= hostTolerance)
    )
      conflicts.push({
        id: `${vectorConflictPrefix}orphan_${opening.id}`,
        code: 'VECTOR_HOST_ABSENT',
        candidateId: opening.id,
        question: `Which wall hosts ${opening.id}?`,
        chosen: 'the opening keeps the position the drawing states and waits for a host',
        reason: 'a wall band the drawing states runs through this opening, but the opening carries no host',
      })
  }
  if (footprint && footprint.length >= 3)
    for (const room of reading.filter((item) => item.kind === 'room' && item.id.startsWith('vx_')))
      if (!room.points.every((point) => withinFootprint(point, footprint)))
        conflicts.push({
          id: `${vectorConflictPrefix}room_${room.id}`,
          code: 'VECTOR_ROOM_OUTSIDE',
          candidateId: room.id,
          question: `Does ${room.id} belong inside the footprint the reading declared?`,
          chosen: 'the room keeps the polygon the drawing states',
          reason: 'its polygon falls outside the declared footprint, so the two readings disagree',
        })
  for (const band of bands)
    if (!present.has(band.id) && !rejected.has(band.id))
      conflicts.push({
        id: `${vectorConflictPrefix}drop_${band.id}`,
        code: 'VECTOR_WALL_DROPPED',
        candidateId: band.id,
        question: `Is ${band.id} a wall of the building?`,
        chosen: 'the band the drawing states is retained as evidence for review',
        reason: 'the reading does not contain it and recorded no reason for dropping it',
      })
  for (const wall of reading.filter((item) => item.kind === 'wall')) {
    if (wall.id.startsWith('cv_') || wall.id.startsWith('vx_')) continue
    const band = bands.find((item) => liesAlong(wall, item))
    if (band)
      conflicts.push({
        id: `${vectorConflictPrefix}dup_${wall.id}`,
        code: 'VECTOR_WALL_DUPLICATE',
        candidateId: wall.id,
        question: `Is ${wall.id} the same wall as ${band.id}?`,
        chosen: `the band the drawing states, ${band.id}, is the wall`,
        reason: 'it runs along that band, so erecting both would double the wall',
      })
  }
  return conflicts.slice(0, maximumConflicts)
}

/** The conflicts as the ledger entries the reading carries. */
export const vectorAmbiguities = (conflicts: VectorConflict[]) =>
  conflicts.map((conflict) => ({
    id: conflict.id,
    question: conflict.question,
    chosen: conflict.chosen,
    reason: conflict.reason,
  }))

/** The review issues the recorded conflicts raise. */
export function vectorConflictIssues(proposal: Intelligence) {
  return (proposal.understanding?.ambiguities || [])
    .filter((entry) => entry.id.startsWith(vectorConflictPrefix))
    .map((entry) => {
      const candidateId = entry.id.replace(/^vx_c_[a-z]+_/, '')
      return {
        code: 'VECTOR_READING_CONFLICT',
        severity: 'warning' as const,
        message: `${entry.question} ${entry.reason}`,
        candidateId,
      }
    })
}
