import { expect, test } from 'bun:test'
import { parseDxf } from '../src/modules/cad/dxf-read'
import { placeEntities } from '../src/modules/cad/dxf-transform'
import { bulgePoints } from '../src/modules/cad/dxf-geometry'
import { tessellate } from '../src/modules/cad/dxf-tessellate'
import { dxfDocument, entity, groups, section } from './dxf-builder'

const limits = { maxBytes: 32_000_000, maxEntities: 200_000, timeoutMs: 60_000 }

// A bulged vertex carries the arc that starts at it and ends at the next vertex. The arc has to
// land on both, or a long polyline of bulged vertices walks away from the drawing entirely.
const bulgedArc = (bulge: number) =>
  dxfDocument([
    section(
      'HEADER',
      groups([
        [9, '$ACADVER'],
        [1, 'AC1015'],
        [9, '$INSUNITS'],
        [70, 4],
      ]),
    ),
    section(
      'ENTITIES',
      entity('LWPOLYLINE', [
        [8, 'WALLS'],
        [90, 2],
        [70, 0],
        [10, 0],
        [20, 0],
        [42, bulge],
        [10, 1000],
        [20, 0],
      ]),
    ),
  ])

const arcOf = (bulge: number) => {
  const model = parseDxf(bulgedArc(bulge), limits.maxEntities)
  const scene = tessellate(placeEntities(model, limits.maxEntities))
  return scene.strokes[0].points
}

test('a bulged vertex draws an arc that ends on the next vertex', () => {
  for (const bulge of [0.5, 0.52056705, -0.5, -0.41421356, 2]) {
    const points = arcOf(bulge)
    const first = points[0]
    const last = points[points.length - 1]
    expect(Math.hypot(first.x, first.y)).toBeLessThan(1e-9)
    expect(Math.hypot(last.x - 1000, last.y)).toBeLessThan(1e-9)
  }
})

test('a positive bulge sweeps counter-clockwise and a negative one sweeps clockwise', () => {
  // The DXF rule: the bulge is the tangent of a quarter of the included angle, negative when the
  // arc turns clockwise. A counter-clockwise arc bulges to the right of the direction of travel.
  const from = { x: 0, y: 0 },
    to = { x: 1000, y: 0 }
  const positive = bulgePoints(from, to, 0.5),
    negative = bulgePoints(from, to, -0.5)
  const middle = (points: { x: number; y: number }[]) => points[Math.floor(points.length / 2)]
  for (const points of [positive, negative]) {
    expect(middle(points).x).toBeGreaterThan(0)
    expect(middle(points).x).toBeLessThan(1000)
  }
  expect(middle(positive).y).toBeLessThan(0)
  expect(middle(negative).y).toBeGreaterThan(0)
})
