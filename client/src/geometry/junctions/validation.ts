import type { Level, Point, Wall } from '../../domain/types'
import { wallSolids } from '../walls'
import { wallPrismPieces } from './pieces'
import { resolveWallJunctions } from './resolve'
import { polygonArea, validPolygon } from './spans'
import type { PrismPiece } from './types'

export type GeometryIssue = {
  kind: 'degenerate' | 'invalid-height' | 'overlap'
  wallIds: string[]
  message: string
}

/** Convex plan-polygon intersection, used to detect coincident wall volumes. */
export function polygonIntersectionArea(subject: Point[], clip: Point[]) {
  const direction = Math.sign(polygonArea(clip)) || 1
  let output = subject
  for (let i = 0; i < clip.length && output.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length],
      input = output,
      inside = (p: Point) => direction * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) >= -1e-8
    output = []
    for (let j = 0; j < input.length; j++) {
      const current = input[j],
        previous = input[(j + input.length - 1) % input.length],
        currentInside = inside(current),
        previousInside = inside(previous)
      if (currentInside !== previousInside) {
        const dx = current.x - previous.x,
          dz = current.z - previous.z,
          ex = b.x - a.x,
          ez = b.z - a.z,
          denominator = dx * ez - dz * ex
        if (Math.abs(denominator) > 1e-10) {
          const t = ((a.x - previous.x) * ez - (a.z - previous.z) * ex) / denominator
          output.push({ x: previous.x + t * dx, z: previous.z + t * dz })
        }
      }
      if (currentInside) output.push(current)
    }
  }
  return output.length >= 3 ? Math.abs(polygonArea(output)) : 0
}

const intersectsVertically = (a: PrismPiece, b: PrismPiece) =>
  Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) > 0.001

type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
function polygonBox(polygon: Point[]): Box {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (const p of polygon) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
  }
  return { minX, maxX, minZ, maxZ }
}
const boxesOverlap = (a: Box, b: Box) =>
  a.minX < b.maxX - 1e-6 && a.maxX > b.minX + 1e-6 && a.minZ < b.maxZ - 1e-6 && a.maxZ > b.minZ + 1e-6

/**
 * Validate the wall volumes, not their visual appearance. Intentional openings
 * are already absent from the solids, so any remaining overlap is a defect.
 */
export function validateWallGeometry(level: Pick<Level, 'walls' | 'doors' | 'windows' | 'passages'>) {
  const joins = resolveWallJunctions(level.walls),
    issues: GeometryIssue[] = [],
    rows: { wall: Wall; piece: PrismPiece; box: Box }[] = []
  for (const wall of level.walls) {
    if (
      !Number.isFinite(wall.start.x) ||
      !Number.isFinite(wall.start.z) ||
      !Number.isFinite(wall.end.x) ||
      !Number.isFinite(wall.end.z) ||
      !Number.isFinite(wall.thickness) ||
      !Number.isFinite(wall.height)
    ) {
      issues.push({
        kind: 'degenerate',
        wallIds: [wall.id],
        message: `Wall ${wall.id} contains non-finite dimensions or coordinates.`,
      })
      continue
    }
    if (wall.height <= 0.001 || wall.thickness <= 0.001) {
      issues.push({
        kind: 'invalid-height',
        wallIds: [wall.id],
        message: `Wall ${wall.id} has invalid thickness or height.`,
      })
      continue
    }
    if (wall.curve) continue
    const solids = wallSolids(wall, level.doors, level.windows, level.passages)
    for (const piece of wallPrismPieces(wall, solids, joins.get(wall.id), false)) {
      if (piece.kind !== 'full') continue
      if (!validPolygon(piece.polygon))
        issues.push({
          kind: 'degenerate',
          wallIds: [wall.id],
          message: `Wall ${wall.id} has a degenerate prism.`,
        })
      if (piece.top - piece.bottom <= 0.001)
        issues.push({
          kind: 'invalid-height',
          wallIds: [wall.id],
          message: `Wall ${wall.id} has no solid height.`,
        })
      rows.push({ wall, piece, box: polygonBox(piece.polygon) })
    }
  }
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i],
        b = rows[j]
      if (a.wall === b.wall || !intersectsVertically(a.piece, b.piece) || !boxesOverlap(a.box, b.box))
        continue
      const area = polygonIntersectionArea(a.piece.polygon, b.piece.polygon)
      if (area > 0.00001)
        issues.push({
          kind: 'overlap',
          wallIds: [a.wall.id, b.wall.id],
          message: `Walls ${a.wall.id} and ${b.wall.id} overlap by ${area.toFixed(4)} m².`,
        })
    }
  return issues
}
