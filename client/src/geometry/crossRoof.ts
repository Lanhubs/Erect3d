import type { Point, Roof } from '../domain/types'
import type { RoofBounds, RoofLayout } from './roof'
import { roofEaveHeight } from './roofSeat'
import { roofPlaneHeightAt, solvedRoofLayout, visibleRoofPieces, type RoofPlane } from './planarRoof'

type Rect = { min: number; max: number; crossMin: number; crossMax: number }
type CanonicalFace = { polygon: Point[]; c: number; gu: number; gv: number }

export function crossRoofPlanes(bounds: RoofBounds, roof: Roof): RoofPlane[] {
  const x0 = bounds.minX - roof.overhang,
    x1 = bounds.maxX + roof.overhang
  const z0 = bounds.minZ - roof.overhang,
    z1 = bounds.maxZ + roof.overhang
  // Equal-pitch hips always ridge along the longer span; a manual gable
  // direction cannot be allowed to invert hip end triangles.
  const alongX =
    roof.shape === 'cross-hip'
      ? x1 - x0 >= z1 - z0
      : roof.ridgeDirection === 'x' || (roof.ridgeDirection !== 'z' && x1 - x0 >= z1 - z0)
  const longMin = alongX ? x0 : z0,
    longMax = alongX ? x1 : z1
  const crossMin = alongX ? z0 : x0,
    crossMax = alongX ? z1 : x1
  // The wing must remain longer on its own ridge axis for an equal-pitch hip.
  const wingHalf = Math.min((longMax - longMin) * 0.44, (crossMax - crossMin) * 0.48)
  const longMid = (longMin + longMax) / 2,
    eave = roofEaveHeight(bounds, roof)
  const slope = Math.tan((roof.pitch * Math.PI) / 180),
    hip = roof.shape === 'cross-hip'
  const planes: RoofPlane[] = []
  const add = (rect: Rect, ridgeX: boolean, group: 'main' | 'wing', hipped: boolean) => {
    const { min: u0, max: u1, crossMin: v0, crossMax: v1 } = rect
    const vm = (v0 + v1) / 2,
      half = (v1 - v0) / 2
    const faces: CanonicalFace[] = hipped
      ? [
          {
            polygon: [
              { x: u0, z: v0 },
              { x: u1, z: v0 },
              { x: u1 - half, z: vm },
              { x: u0 + half, z: vm },
            ],
            c: eave - slope * v0,
            gu: 0,
            gv: slope,
          },
          {
            polygon: [
              { x: u1, z: v1 },
              { x: u0, z: v1 },
              { x: u0 + half, z: vm },
              { x: u1 - half, z: vm },
            ],
            c: eave + slope * v1,
            gu: 0,
            gv: -slope,
          },
          {
            polygon: [
              { x: u0, z: v1 },
              { x: u0, z: v0 },
              { x: u0 + half, z: vm },
            ],
            c: eave - slope * u0,
            gu: slope,
            gv: 0,
          },
          {
            polygon: [
              { x: u1, z: v0 },
              { x: u1, z: v1 },
              { x: u1 - half, z: vm },
            ],
            c: eave + slope * u1,
            gu: -slope,
            gv: 0,
          },
        ]
      : [
          {
            polygon: [
              { x: u0, z: v0 },
              { x: u1, z: v0 },
              { x: u1, z: vm },
              { x: u0, z: vm },
            ],
            c: eave - slope * v0,
            gu: 0,
            gv: slope,
          },
          {
            polygon: [
              { x: u1, z: v1 },
              { x: u0, z: v1 },
              { x: u0, z: vm },
              { x: u1, z: vm },
            ],
            c: eave + slope * v1,
            gu: 0,
            gv: -slope,
          },
        ]
    faces.forEach((face, index) => {
      const point = (p: Point): Point => (ridgeX ? { x: p.x, z: p.z } : { x: p.z, z: p.x })
      const swapped = !ridgeX
      planes.push({
        id: `${group}-${index}`,
        group,
        polygon: face.polygon.map(point),
        c: face.c,
        gx: swapped ? face.gv : face.gu,
        gz: swapped ? face.gu : face.gv,
      })
    })
  }
  const main = { min: longMin, max: longMax, crossMin, crossMax }
  const wing = alongX
    ? { min: z0, max: z1, crossMin: longMid - wingHalf, crossMax: longMid + wingHalf }
    : { min: x0, max: x1, crossMin: longMid - wingHalf, crossMax: longMid + wingHalf }
  // A second concentric hip envelope is wholly below the main one. A real
  // crossing wing therefore keeps its gable ends; the main roof has the hips.
  add(main, alongX, 'main', hip)
  add(wing, !alongX, 'wing', false)
  return planes
}

export function crossRoofHeightAt(bounds: RoofBounds, roof: Roof, x: number, z: number) {
  return roofPlaneHeightAt(crossRoofPlanes(bounds, roof), { x, z })
}

/** Exact upper envelope of two perpendicular roofs, not a sampled height grid. */
export function crossRoofLayout(bounds: RoofBounds, roof: Roof): RoofLayout {
  return solvedRoofLayout(visibleRoofPieces(crossRoofPlanes(bounds, roof)))
}
