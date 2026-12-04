import type { Roof } from '../domain/types'
import type { RoofBounds, RoofLayout, Vertex } from './roof'
import { roofEaveHeight } from './roofSeat'

/** Gable and hip forms over the overhang-expanded bounding rectangle. */
export function pitchedRoofLayout(bounds: RoofBounds, roof: Roof): RoofLayout {
  const x0 = bounds.minX - roof.overhang,
    x1 = bounds.maxX + roof.overhang,
    z0 = bounds.minZ - roof.overhang,
    z1 = bounds.maxZ + roof.overhang,
    mx = (x0 + x1) / 2,
    mz = (z0 + z1) / 2,
    pitch = Math.tan((roof.pitch * Math.PI) / 180),
    eave = roofEaveHeight(bounds, roof),
    alongX =
      roof.shape === 'hip'
        ? x1 - x0 >= z1 - z0
        : roof.ridgeDirection === 'x' || (roof.ridgeDirection !== 'z' && x1 - x0 >= z1 - z0),
    p = (x: number, y: number, z: number): Vertex => [x, y, z]
  if (roof.shape === 'gable') {
    const rise = (alongX ? (z1 - z0) / 2 : (x1 - x0) / 2) * pitch,
      y = eave + rise
    if (alongX) {
      const a = p(x0, y, mz),
        b = p(x1, y, mz)
      return {
        faces: [
          [p(x0, eave, z0), p(x1, eave, z0), b, a],
          [a, b, p(x1, eave, z1), p(x0, eave, z1)],
        ],
        gables: [
          [p(x0, eave, z0), a, p(x0, eave, z1)],
          [p(x1, eave, z0), b, p(x1, eave, z1)],
        ],
        eaves: [
          [p(x0, eave, z0), p(x1, eave, z0)],
          [p(x0, eave, z1), p(x1, eave, z1)],
        ],
        barge: [
          [p(x0, eave, z0), a],
          [a, p(x0, eave, z1)],
          [p(x1, eave, z0), b],
          [b, p(x1, eave, z1)],
        ],
        ridge: [[a, b]],
      }
    }
    const a = p(mx, y, z0),
      b = p(mx, y, z1)
    return {
      faces: [
        [p(x0, eave, z0), a, b, p(x0, eave, z1)],
        [a, p(x1, eave, z0), p(x1, eave, z1), b],
      ],
      gables: [
        [p(x0, eave, z0), a, p(x1, eave, z0)],
        [p(x0, eave, z1), b, p(x1, eave, z1)],
      ],
      eaves: [
        [p(x0, eave, z0), p(x0, eave, z1)],
        [p(x1, eave, z0), p(x1, eave, z1)],
      ],
      barge: [
        [p(x0, eave, z0), a],
        [a, p(x1, eave, z0)],
        [p(x0, eave, z1), b],
        [b, p(x1, eave, z1)],
      ],
      ridge: [[a, b]],
    }
  }
  const half = alongX ? (z1 - z0) / 2 : (x1 - x0) / 2,
    rise = half * pitch,
    y = eave + rise
  if (alongX) {
    const a = p(x0 + half, y, mz),
      b = p(x1 - half, y, mz)
    return {
      faces: [
        [p(x0, eave, z0), p(x1, eave, z0), b, a],
        [a, b, p(x1, eave, z1), p(x0, eave, z1)],
        [p(x0, eave, z0), a, p(x0, eave, z1)],
        [p(x1, eave, z0), p(x1, eave, z1), b],
      ],
      gables: [],
      eaves: [
        [p(x0, eave, z0), p(x1, eave, z0)],
        [p(x1, eave, z0), p(x1, eave, z1)],
        [p(x1, eave, z1), p(x0, eave, z1)],
        [p(x0, eave, z1), p(x0, eave, z0)],
      ],
      ridge: [[a, b]],
      hips: [
        [p(x0, eave, z0), a],
        [p(x0, eave, z1), a],
        [p(x1, eave, z0), b],
        [p(x1, eave, z1), b],
      ],
    }
  }
  const a = p(mx, y, z0 + half),
    b = p(mx, y, z1 - half)
  return {
    faces: [
      [p(x0, eave, z0), a, b, p(x0, eave, z1)],
      [a, p(x1, eave, z0), p(x1, eave, z1), b],
      [p(x0, eave, z0), p(x1, eave, z0), a],
      [p(x0, eave, z1), b, p(x1, eave, z1)],
    ],
    gables: [],
    eaves: [
      [p(x0, eave, z0), p(x1, eave, z0)],
      [p(x1, eave, z0), p(x1, eave, z1)],
      [p(x1, eave, z1), p(x0, eave, z1)],
      [p(x0, eave, z1), p(x0, eave, z0)],
    ],
    ridge: [[a, b]],
    hips: [
      [p(x0, eave, z0), a],
      [p(x1, eave, z0), a],
      [p(x0, eave, z1), b],
      [p(x1, eave, z1), b],
    ],
  }
}
