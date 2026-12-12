import type { Candidate } from '../../contracts/analysis'
import type { ImageScale } from './candidateChecks'

type PixelPoint = { x: number; y: number }
const cross = (a: PixelPoint, b: PixelPoint) => a.x * b.y - a.y * b.x
const distance = (a: PixelPoint, b: PixelPoint) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Insert real wall intersections into straight wall polylines. Measured and AI
 * wall IDs stay stable, so a door can still resolve every segment through the
 * original hostMap instead of being stranded on a newly created duplicate ID.
 */
export function canonicalizeWallIntersections(candidates: Candidate[], scale?: ImageScale) {
  if (!scale) return { candidates, intersections: 0 }
  const walls = candidates
    .filter((candidate) => candidate.kind === 'wall' && !candidate.curve && candidate.points.length === 2)
    .map((candidate) => {
      return {
        candidate,
        points: candidate.points.map((point) => ({ x: point.x * scale.width, y: point.y * scale.height })),
      }
    })
  let intersections = 0

  const insert = (wall: (typeof walls)[number], point: PixelPoint) => {
    const [start, end] = wall.points
    const dx = end.x - start.x,
      dy = end.y - start.y,
      length = Math.hypot(dx, dy)
    if (length < 0.001) return
    const fraction = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (length * length)))
    const next = [...wall.points]
    const projected = { x: start.x + dx * fraction, y: start.y + dy * fraction }
    if (next.some((existing) => distance(existing, point) <= 0.5)) return
    if (distance(projected, start) <= 2.5) next[0] = point
    else if (distance(projected, end) <= 2.5) next[1] = point
    else {
      next.splice(1, 0, projected)
      intersections++
    }
    wall.points = next
  }

  // A few passes handle chains of T-junctions without creating duplicate IDs or
  // unbounded transitive endpoint clusters.
  for (let pass = 0; pass < 3; pass++) {
    let changed = false
    for (let i = 0; i < walls.length; i++) {
      for (let j = i + 1; j < walls.length; j++) {
        const a = walls[i], b = walls[j]
        const [a0, a1] = a.points,
          [b0, b1] = b.points,
          da = { x: a1.x - a0.x, y: a1.y - a0.y },
          db = { x: b1.x - b0.x, y: b1.y - b0.y },
          denominator = cross(da, db)
        if (Math.abs(denominator) < 0.04) continue
        const lengthA = Math.hypot(da.x, da.y),
          lengthB = Math.hypot(db.x, db.y)
        if (lengthA < 0.001 || lengthB < 0.001) continue
        const delta = { x: b0.x - a0.x, y: b0.y - a0.y },
          ta = cross(delta, db) / denominator,
          tb = cross(delta, da) / denominator,
          tolerance = Math.max(
            1.5,
            Math.min(
              6,
              ((a.candidate.thickness || 0.006) + (b.candidate.thickness || 0.006)) *
                scale.width *
                0.35,
            ),
          )
        if (
          ta < -tolerance / lengthA ||
          tb < -tolerance / lengthB ||
          ta > 1 + tolerance / lengthA ||
          tb > 1 + tolerance / lengthB
        )
          continue
        const clampedA = Math.max(0, Math.min(1, ta)),
          point = { x: a0.x + da.x * clampedA, y: a0.y + da.y * clampedA },
          previousA = a.points,
          previousB = b.points
        insert(a, point)
        insert(b, point)
        if (previousA.length !== a.points.length || previousB.length !== b.points.length) {
          intersections++
          changed = true
        }
      }
    }
    if (!changed) break
  }

  const canonical = new Map(walls.map((wall) => [wall.candidate.id, wall]))
  const output = candidates.map((candidate) => {
    const wall = canonical.get(candidate.id)
    if (!wall) return candidate
    return {
      ...candidate,
      points: wall.points.map((point) => ({ x: point.x / scale.width, y: point.y / scale.height })),
    }
  })
  return { candidates: output, intersections }
}
