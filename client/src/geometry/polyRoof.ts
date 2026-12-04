import type { Point, Roof } from '../domain/types'
import { containsPoint } from './polygons'
import { solvedRoofLayout, visibleRoofPieces, type RoofPlane } from './planarRoof'
import { roofLayout, type RoofBounds, type RoofLayout } from './roof'
import { clipRoofLayout } from './roofFootprint'
import { roofOverhang } from './roofOverhang'
import { roofEaveHeight } from './roofSeat'
import { simplifyPlanPolygon } from './roomTopology'

type Rect = { x0: number; x1: number; z0: number; z1: number }

function isRectilinear(ring: Point[]) {
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length]
    return Math.abs(a.x - b.x) < 1e-4 || Math.abs(a.z - b.z) < 1e-4
  })
}

function uniqueSorted(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const out: number[] = []
  for (const v of sorted) {
    if (!out.length || v - out[out.length - 1] > 1e-4) out.push(v)
  }
  return out
}

function maximalRectangles(boundary: Point[]): Rect[] | null {
  const xs = uniqueSorted(boundary.map((p) => p.x)),
    zs = uniqueSorted(boundary.map((p) => p.z))
  const nx = xs.length - 1,
    nz = zs.length - 1
  if (nx < 1 || nz < 1 || nx > 24 || nz > 24) return null
  const grid: boolean[][] = Array.from({ length: nx }, (_, i) =>
    Array.from({ length: nz }, (_, j) =>
      containsPoint(boundary, { x: (xs[i] + xs[i + 1]) / 2, z: (zs[j] + zs[j + 1]) / 2 }),
    ),
  )
  const allInside = (i0: number, i1: number, j0: number, j1: number) => {
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if (!grid[i][j]) return false
    return true
  }
  const candidates: Array<{ i0: number; i1: number; j0: number; j1: number; area: number }> = []
  for (let i0 = 0; i0 < nx; i0++)
    for (let j0 = 0; j0 < nz; j0++) {
      if (!grid[i0][j0]) continue
      for (let i1 = i0 + 1; i1 <= nx; i1++)
        for (let j1 = j0 + 1; j1 <= nz; j1++) {
          if (!allInside(i0, i1, j0, j1)) continue
          const expL = i0 > 0 && allInside(i0 - 1, i1, j0, j1)
          const expR = i1 < nx && allInside(i0, i1 + 1, j0, j1)
          const expB = j0 > 0 && allInside(i0, i1, j0 - 1, j1)
          const expT = j1 < nz && allInside(i0, i1, j0, j1 + 1)
          if (expL || expR || expB || expT) continue
          candidates.push({ i0, i1, j0, j1, area: (xs[i1] - xs[i0]) * (zs[j1] - zs[j0]) })
        }
    }
  candidates.sort((a, b) => b.area - a.area)
  const covered = Array.from({ length: nx }, () => Array(nz).fill(false))
  const chosen: Rect[] = []
  for (const rect of candidates) {
    let adds = false
    for (let i = rect.i0; i < rect.i1 && !adds; i++)
      for (let j = rect.j0; j < rect.j1 && !adds; j++) if (!covered[i][j]) adds = true
    if (!adds) continue
    for (let i = rect.i0; i < rect.i1; i++) for (let j = rect.j0; j < rect.j1; j++) covered[i][j] = true
    chosen.push({ x0: xs[rect.i0], x1: xs[rect.i1], z0: zs[rect.j0], z1: zs[rect.j1] })
  }
  return chosen.length > 1 ? chosen : null
}

function touchesEnd(rects: Rect[], index: number, alongX: boolean, u: number, v0: number, v1: number) {
  return rects.some((other, j) => {
    if (j === index) return false
    const ou0 = alongX ? other.x0 : other.z0,
      ou1 = alongX ? other.x1 : other.z1
    const ov0 = alongX ? other.z0 : other.x0,
      ov1 = alongX ? other.z1 : other.x1
    return u >= ou0 - 1e-4 && u <= ou1 + 1e-4 && Math.min(v1, ov1) - Math.max(v0, ov0) > 1e-4
  })
}

function rectPlanes(
  rect: Rect,
  index: number,
  rects: Rect[],
  eave: number,
  slope: number,
  gable: boolean,
): RoofPlane[] {
  const { x0, x1, z0, z1 } = rect
  const alongX = x1 - x0 >= z1 - z0
  const u0 = alongX ? x0 : z0,
    u1 = alongX ? x1 : z1
  const v0 = alongX ? z0 : x0,
    v1 = alongX ? z1 : x1
  const vm = (v0 + v1) / 2,
    half = (v1 - v0) / 2
  const group = `wing-${index}`
  const hipStart = !gable || touchesEnd(rects, index, alongX, u0, v0, v1)
  const hipEnd = !gable || touchesEnd(rects, index, alongX, u1, v0, v1)
  const sInset = hipStart ? half : 0,
    eInset = hipEnd ? half : 0
  const mapPoint = (u: number, v: number): Point => (alongX ? { x: u, z: v } : { x: v, z: u })
  const faces: Array<{ poly: [number, number][]; c: number; gu: number; gv: number }> = [
    {
      poly: [
        [u0, v0],
        [u1, v0],
        [u1 - eInset, vm],
        [u0 + sInset, vm],
      ],
      c: eave - slope * v0,
      gu: 0,
      gv: slope,
    },
    {
      poly: [
        [u1, v1],
        [u0, v1],
        [u0 + sInset, vm],
        [u1 - eInset, vm],
      ],
      c: eave + slope * v1,
      gu: 0,
      gv: -slope,
    },
  ]
  if (hipStart)
    faces.push({
      poly: [
        [u0, v1],
        [u0, v0],
        [u0 + half, vm],
      ],
      c: eave - slope * u0,
      gu: slope,
      gv: 0,
    })
  if (hipEnd)
    faces.push({
      poly: [
        [u1, v0],
        [u1, v1],
        [u1 - half, vm],
      ],
      c: eave + slope * u1,
      gu: -slope,
      gv: 0,
    })
  return faces.map((f, faceIdx) => ({
    id: `${group}-${faceIdx}`,
    group,
    polygon: f.poly.map(([u, v]) => mapPoint(u, v)),
    c: f.c,
    gx: alongX ? f.gu : f.gv,
    gz: alongX ? f.gv : f.gu,
  }))
}

/**
 * Solve roofs over arbitrary footprints. Concave rectilinear footprints (L/T/U/stepped)
 * with hip or gable shapes decompose into intersecting wing envelopes with exact
 * valleys, ridges and constant eave heights rather than clipping one bounding-box slope.
 */
export function footprintRoofLayout(
  footprint: Point[],
  roof: Roof,
  top: number,
  voids: Point[][] = [],
  boundsOverride?: RoofBounds,
): RoofLayout {
  const xs = footprint.map((p) => p.x),
    zs = footprint.map((p) => p.z)
  const bounds: RoofBounds = boundsOverride ?? {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
    top,
  }
  const boundary = roofOverhang(footprint, roof.overhang)
  const simple = simplifyPlanPolygon(boundary)
  if ((roof.shape === 'hip' || roof.shape === 'gable') && simple.length >= 6 && isRectilinear(simple)) {
    const rects = maximalRectangles(simple)
    if (rects) {
      const eave = roofEaveHeight(bounds, roof),
        slope = Math.tan((roof.pitch * Math.PI) / 180)
      const planes = rects.flatMap((rect, index) =>
        rectPlanes(rect, index, rects, eave, slope, roof.shape === 'gable'),
      )
      const solved = solvedRoofLayout(visibleRoofPieces(planes))
      if (solved.faces.length) return voids.length ? clipRoofLayout(solved, simple, voids) : solved
    }
  }
  return clipRoofLayout(roofLayout(bounds, roof), boundary, voids)
}
