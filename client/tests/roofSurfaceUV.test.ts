import { expect, test } from 'bun:test'
import { roofSurfaceGeometry } from '../src/geometry/roofSurfaceGeometry'
import type { Vertex } from '../src/geometry/roof'

function uvAt(geometry: ReturnType<typeof roofSurfaceGeometry>, vertex: Vertex) {
  const positions = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv')
  for (let i = 0; i < positions.count; i++)
    if (vertex.every((value, axis) => Math.abs(positions.getComponent(i, axis) - value) < 1e-5))
      return [uv.getX(i), uv.getY(i)]
  throw new Error(`Missing vertex ${vertex}`)
}

test('roof covering UVs follow the eave and true slope distance in metres', () => {
  const eaveA: Vertex = [0, 3, 0],
    eaveB: Vertex = [4, 3, 0],
    ridgeB: Vertex = [4, 4.5, 3],
    ridgeA: Vertex = [0, 4.5, 3],
    geometry = roofSurfaceGeometry([[eaveA, eaveB, ridgeB, ridgeA]]),
    a = uvAt(geometry, eaveA),
    b = uvAt(geometry, eaveB),
    ridge = uvAt(geometry, ridgeA)
  expect(Math.abs(b[0] - a[0])).toBeCloseTo(2, 6)
  expect(ridge[0]).toBeCloseTo(a[0], 6)
  expect(Math.abs(ridge[1] - a[1])).toBeCloseTo(Math.hypot(3, 1.5) / 2, 6)
  expect(b[1]).toBeCloseTo(a[1], 6)
  geometry.dispose()
})

test('flat and vertical panels retain finite physical UVs', () => {
  for (const face of [
    [
      [0, 3, 0],
      [4, 3, 0],
      [4, 3, 5],
      [0, 3, 5],
    ],
    [
      [0, 0, 0],
      [4, 0, 0],
      [4, 3, 0],
      [0, 3, 0],
    ],
  ] as Vertex[][]) {
    const geometry = roofSurfaceGeometry([face]),
      uv = geometry.getAttribute('uv')
    expect(Array.from(uv.array).every(Number.isFinite)).toBe(true)
    expect(Math.max(...uv.array) - Math.min(...uv.array)).toBeGreaterThan(0)
    geometry.dispose()
  }
})
