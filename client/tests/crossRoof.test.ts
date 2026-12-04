import { expect, test } from 'bun:test'
import { defaultRoof, type RoofShape } from '../src/domain/types'
import { crossRoofHeightAt } from '../src/geometry/crossRoof'
import { roofLayout, type Vertex } from '../src/geometry/roof'
import { roofHeightAt } from '../src/geometry/roofClosure'
import { ROOF_THICKNESS } from '../src/geometry/roofSeat'
import { roofBoundaryEdges } from '../src/geometry/roofBoundary'
import { clipRoofLayout } from '../src/geometry/roofFootprint'
import { roofOverhang } from '../src/geometry/roofOverhang'

const bounds = { minX: 0, maxX: 12, minZ: 0, maxZ: 8, top: 2.9 }
const shapes = ['cross-gable', 'cross-hip'] as RoofShape[]
const projectedArea = (faces: Vertex[][]) =>
  faces.reduce(
    (sum, [a, b, c]) => sum + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2,
    0,
  )

test('exact cross-roof sheets agree with their analytic planes everywhere', () => {
  for (const shape of shapes)
    for (const ridgeDirection of ['auto', 'x', 'z'] as const) {
      const roof = { ...defaultRoof, shape, ridgeDirection, overhang: 0.4 },
        layout = roofLayout(bounds, roof)
      expect(layout.faces.length).toBeLessThan(60)
      expect(projectedArea(layout.faces)).toBeCloseTo(12.8 * 8.8, 8)
      for (let x = -0.4; x <= 12.4; x += 0.7)
        for (let z = -0.4; z <= 8.4; z += 0.65) {
          const surface = roofHeightAt(layout.faces, { x, z }),
            analytic = crossRoofHeightAt(bounds, roof, x, z)
          if (Number.isFinite(analytic)) expect(surface).toBeCloseTo(analytic, 7)
        }
    }
})

test('cross roofs expose real eave, barge, ridge, hip and valley intersections', () => {
  for (const shape of shapes) {
    const layout = roofLayout(bounds, { ...defaultRoof, shape, overhang: 0.4 }),
      folds = [...layout.ridge, ...(layout.hips ?? []), ...(layout.valleys ?? [])]
    expect(layout.eaves.length).toBeGreaterThan(0)
    expect(layout.barge!.length).toBeGreaterThan(0)
    expect(layout.ridge.length).toBeGreaterThan(0)
    expect(layout.valleys!.length).toBeGreaterThan(0)
    expect((layout.hips ?? []).length > 0).toBe(shape === 'cross-hip')
    expect(layout.faces.every((face) => face.length === 3)).toBe(true)
    for (const [a, b] of folds) {
      expect(roofHeightAt(layout.faces, { x: a[0], z: a[2] })).toBeCloseTo(a[1], 7)
      expect(roofHeightAt(layout.faces, { x: b[0], z: b[2] })).toBeCloseTo(b[1], 7)
    }
  }
})

test('cross hips need no artificial wing lift and still seat on every wall corner', () => {
  const roof = { ...defaultRoof, shape: 'cross-hip' as RoofShape, overhang: 0.4 },
    layout = roofLayout(bounds, roof)
  for (const [x, z] of [
    [0, 0],
    [12, 0],
    [12, 8],
    [0, 8],
  ])
    expect(crossRoofHeightAt(bounds, roof, x, z)).toBeCloseTo(bounds.top + ROOF_THICKNESS, 8)
  expect(Math.max(...layout.faces.flat().map((point) => point[1]))).toBeLessThan(bounds.top + 3)
})

test('T-junction-safe boundaries follow the complete clipped roof perimeter', () => {
  const footprint = [
      { x: 0, z: 0 },
      { x: 12, z: 0 },
      { x: 12, z: 4 },
      { x: 7, z: 4 },
      { x: 7, z: 8 },
      { x: 0, z: 8 },
    ],
    boundary = roofOverhang(footprint, 0.4),
    length = (edges: [Vertex, Vertex][]) =>
      edges.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[2] - a[2]), 0),
    expected = boundary.reduce((sum, a, index) => {
      const b = boundary[(index + 1) % boundary.length]
      return sum + Math.hypot(b.x - a.x, b.z - a.z)
    }, 0)
  for (const shape of ['hip', 'gable', ...shapes] as RoofShape[]) {
    const layout = clipRoofLayout(roofLayout(bounds, { ...defaultRoof, shape }), boundary),
      outer = roofBoundaryEdges(layout.faces)
    expect(length(outer)).toBeCloseTo(expected, 7)
    expect(length([...layout.eaves, ...(layout.barge ?? [])])).toBeCloseTo(expected, 7)
  }
})

test('equal-pitch hip ridges cannot invert when a shorter direction is requested', () => {
  for (const shape of ['hip', 'cross-hip'] as RoofShape[]) {
    const automatic = roofLayout(bounds, { ...defaultRoof, shape, ridgeDirection: 'auto' }),
      requested = roofLayout(bounds, { ...defaultRoof, shape, ridgeDirection: 'z' })
    expect(projectedArea(requested.faces)).toBeCloseTo(projectedArea(automatic.faces), 8)
    expect(requested.faces.flat(2).every(Number.isFinite)).toBe(true)
    expect(Math.max(...requested.faces.flat().map((point) => point[1]))).toBeCloseTo(
      Math.max(...automatic.faces.flat().map((point) => point[1])),
      8,
    )
  }
})
