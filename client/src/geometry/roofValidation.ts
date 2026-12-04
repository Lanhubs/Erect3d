import type { Point } from '../domain/types'
import type { RoofFace, RoofLayout } from './roof'
import { roofHeightAt } from './roofClosure'
import { ROOF_THICKNESS } from './roofSeat'

export type RoofGeometryIssue = {
  kind: 'degenerate' | 'non-finite' | 'coverage' | 'support'
  message: string
}
const area = (ring: Point[]) =>
  Math.abs(
    ring.reduce((sum, a, index) => {
      const b = ring[(index + 1) % ring.length]
      return sum + a.x * b.z - b.x * a.z
    }, 0),
  ) / 2
export const roofPlanArea = area

function faceArea(face: RoofFace) {
  const ring = face.map(([x, , z]) => ({ x, z }))
  let total = 0
  for (let i = 1; i < ring.length - 1; i++) total += area([ring[0], ring[i], ring[i + 1]])
  return total
}

/** Validate resolved architectural output, independently of its render mesh. */
export function validateRoofLayout(
  layout: RoofLayout,
  expectedArea: number,
  supports: Point[][],
  wallTop: number,
  closedSupports = true,
): RoofGeometryIssue[] {
  const issues: RoofGeometryIssue[] = []
  if (!layout.faces.length && expectedArea > 1e-6)
    issues.push({ kind: 'coverage', message: 'The roof has no covering sheets over its footprint.' })
  if (layout.faces.some((face) => face.flat().some((value) => !Number.isFinite(value))))
    issues.push({ kind: 'non-finite', message: 'The roof contains a non-finite surface coordinate.' })
  const degenerate = layout.faces.filter((face) => face.length < 3 || faceArea(face) < 1e-8).length
  if (degenerate)
    issues.push({
      kind: 'degenerate',
      message: `${degenerate} roof sheet${degenerate === 1 ? ' is' : 's are'} degenerate.`,
    })
  const covered = layout.faces.reduce((sum, face) => sum + faceArea(face), 0),
    tolerance = Math.max(0.005, expectedArea * 0.0001)
  if (Math.abs(covered - expectedArea) > tolerance)
    issues.push({
      kind: 'coverage',
      message: `Roof sheets cover ${covered.toFixed(2)} m² in plan; the roof perimeter requires ${expectedArea.toFixed(2)} m².`,
    })
  let missingSupport = false,
    buriedSupport = false
  const check = (point: Point) => {
    const height = roofHeightAt(layout.faces, point)
    if (height === null) missingSupport = true
    else if (height - ROOF_THICKNESS < wallTop - 0.005) buriedSupport = true
  }
  for (const ring of supports) {
    ring.forEach(check)
    for (let index = 0; index < (closedSupports ? ring.length : Math.max(0, ring.length - 1)); index++) {
      const a = ring[index],
        b = ring[(index + 1) % ring.length]
      check({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })
    }
  }
  if (missingSupport)
    issues.push({ kind: 'support', message: 'The roof does not extend over every supporting wall edge.' })
  if (buriedSupport)
    issues.push({ kind: 'support', message: 'The roof build-up intersects a supporting wall below its top.' })
  return issues
}
