import { expect, test } from 'bun:test'
import { defaultRoof } from '../src/domain/types'
import { roofLayout, type Vertex } from '../src/geometry/roof'
import {
  DOWNPIPE_SPACING,
  GUTTER_RADIUS,
  GUTTER_THICKNESS,
  gutterEdge,
  roofDownpipes,
} from '../src/geometry/roofDrainage'
import { gutterGeometry } from '../src/geometry/gutterGeometry'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { RoofDrainage } from '../src/rendering/RoofDrainage'

const bounds = { minX: 0, maxX: 12, minZ: 0, maxZ: 8, top: 2.9 },
  supports = [
    [
      { x: 0, z: 0 },
      { x: 12, z: 0 },
      { x: 12, z: 8 },
      { x: 0, z: 8 },
    ],
  ]

test('gutters sit outside their fascia and have a real open channel section', () => {
  const edge: [Vertex, Vertex] = [
      [-0.45, 3, -0.45],
      [12.45, 3, -0.45],
    ],
    [a, b] = gutterEdge(edge, supports)
  expect(a[2]).toBeCloseTo(edge[0][2] - GUTTER_RADIUS - 0.02, 8)
  expect(b[2]).toBeCloseTo(edge[1][2] - GUTTER_RADIUS - 0.02, 8)
  expect(a[1]).toBeCloseTo(2.975, 8)
  const geometry = gutterGeometry(4),
    positions = geometry.getAttribute('position'),
    box = geometry.boundingBox!
  expect(positions.count).toBe(52)
  expect(box.max.y).toBeCloseTo(0, 8)
  expect(box.min.y).toBeCloseTo(-GUTTER_RADIUS, 8)
  expect(box.max.x - box.min.x).toBeCloseTo(4, 8)
  const outer = Math.hypot(positions.getY(1), positions.getZ(1)),
    inner = Math.hypot(positions.getY(14), positions.getZ(14))
  expect(outer - inner).toBeCloseTo(GUTTER_THICKNESS, 8)
  geometry.dispose()
})

test('downpipes are spaced along horizontal eaves and connect to the wall', () => {
  const layout = roofLayout(bounds, defaultRoof),
    pipes = roofDownpipes(layout.eaves, supports, 0.18)
  expect(pipes.length).toBe(10)
  for (const pipe of pipes) {
    expect(Math.abs(pipe.gutter[0] - pipe.wallTop[0])).toBeLessThan(0.46)
    expect(Math.abs(pipe.gutter[2] - pipe.wallTop[2])).toBeLessThan(0.46)
    expect(pipe.wallTop[1]).toBeCloseTo(pipe.gutter[1] - 0.18 - 0.12 + 0.025, 8)
    const onWall =
      (Math.abs(pipe.wallTop[0]) < 0.091 || Math.abs(pipe.wallTop[0] - 12) < 0.091) &&
      pipe.wallTop[2] >= -0.091 &&
      pipe.wallTop[2] <= 8.091
    const onEnd =
      (Math.abs(pipe.wallTop[2]) < 0.091 || Math.abs(pipe.wallTop[2] - 8) < 0.091) &&
      pipe.wallTop[0] >= -0.091 &&
      pipe.wallTop[0] <= 12.091
    expect(onWall || onEnd).toBe(true)
  }
  expect(DOWNPIPE_SPACING).toBe(6)
})

test('raked barge edges and tiny fragments do not receive downpipes', () => {
  const gable = roofLayout(bounds, { ...defaultRoof, shape: 'gable' })
  expect(roofDownpipes(gable.barge ?? [], supports, 0.18)).toEqual([])
  const short: [Vertex, Vertex] = [
    [0, 3, 0],
    [0.5, 3, 0],
  ]
  expect(roofDownpipes([short], supports, 0.18)).toEqual([])
})

test('downpipes are hidden by default so roofs do not grow vertical pipework', () => {
  const layout = roofLayout(bounds, defaultRoof),
    props = { eaves: layout.eaves, supports, fasciaDepth: 0.18, bottom: 0, enabled: true }
  expect(roofDownpipes(layout.eaves, supports, 0.18).length).toBeGreaterThan(0)
  const error = console.error
  console.error = () => {}
  try {
    const without = renderToString(createElement(RoofDrainage, props)),
      withPipes = renderToString(createElement(RoofDrainage, { ...props, downpipes: true })),
      count = (html: string) => (html.match(/<mesh/g) || []).length
    expect(count(withPipes)).toBeGreaterThan(count(without))
  } finally {
    console.error = error
  }
})
