import { expect, test } from 'bun:test'
import { defaultRoof, type RoofShape } from '../src/domain/types'
import { roofLayout, type Vertex } from '../src/geometry/roof'
import { roofPlanArea, validateRoofLayout } from '../src/geometry/roofValidation'
import { clipRoofLayout } from '../src/geometry/roofFootprint'
import { roofOverhang } from '../src/geometry/roofOverhang'
import { roofClosurePanels } from '../src/geometry/roofClosure'
import { fixtureProject } from '../src/domain/fixture'
import { newVeranda, verandaCover } from '../src/geometry/veranda'

const bounds = { minX: 0, maxX: 12, minZ: 0, maxZ: 8, top: 2.9 },
  wall = [
    { x: 0, z: 0 },
    { x: 12, z: 0 },
    { x: 12, z: 8 },
    { x: 0, z: 8 },
  ],
  expanded = roofOverhang(wall, 0.45)

test('resolved roof forms pass coverage and supporting-wall validation', () => {
  for (const shape of ['hip', 'gable', 'shed', 'cross-gable', 'cross-hip', 'butterfly'] as RoofShape[]) {
    const layout = roofLayout(bounds, { ...defaultRoof, shape })
    expect(validateRoofLayout(layout, roofPlanArea(expanded), [wall], bounds.top), shape).toEqual([])
  }
})

test('a clipped concave roof validates against its actual expanded perimeter', () => {
  const footprint = [
      { x: 0, z: 0 },
      { x: 12, z: 0 },
      { x: 12, z: 4 },
      { x: 7, z: 4 },
      { x: 7, z: 8 },
      { x: 0, z: 8 },
    ],
    boundary = roofOverhang(footprint, 0.45),
    layout = clipRoofLayout(roofLayout(bounds, defaultRoof), boundary)
  expect(validateRoofLayout(layout, roofPlanArea(boundary), [footprint], bounds.top)).toEqual([])
})

test('validation reports missing sheets and non-finite geometry', () => {
  const layout = roofLayout(bounds, defaultRoof),
    missing = { ...layout, faces: layout.faces.slice(1) }
  expect(
    validateRoofLayout(missing, roofPlanArea(expanded), [wall], bounds.top).some(
      (issue) => issue.kind === 'coverage',
    ),
  ).toBe(true)
  const invalid = {
    ...layout,
    faces: [
      [
        [0, NaN, 0],
        [1, 3, 0],
        [0, 3, 1],
      ] as Vertex[],
    ],
  }
  expect(validateRoofLayout(invalid, 1, [], bounds.top).some((issue) => issue.kind === 'non-finite')).toBe(
    true,
  )
})

test('an open porch support never creates infill on its open sides', () => {
  const level = fixtureProject().buildings[0].levels[0],
    door = level.doors[0]
  door.veranda = newVeranda(level, door)
  const cover = verandaCover(level, door)!,
    footprint = [
      { x: cover.bounds.minX, z: cover.bounds.minZ },
      { x: cover.bounds.maxX, z: cover.bounds.minZ },
      { x: cover.bounds.maxX, z: cover.bounds.maxZ },
      { x: cover.bounds.minX, z: cover.bounds.maxZ },
    ],
    layout = clipRoofLayout(
      roofLayout(cover.bounds, cover.roof),
      roofOverhang(footprint, cover.roof.overhang),
    ),
    host = [
      [
        { x: cover.bounds.minX, z: 0 },
        { x: cover.bounds.maxX, z: 0 },
      ],
    ]
  expect(
    validateRoofLayout(
      layout,
      roofPlanArea(roofOverhang(footprint, cover.roof.overhang)),
      host,
      cover.bounds.top,
      false,
    ),
  ).toEqual([])
  const elevated = layout.faces.map((face) => face.map(([x, , z]) => [x, cover.bounds.top + 1, z] as Vertex)),
    panels = roofClosurePanels(host, elevated, cover.bounds.top, false)
  expect(panels.length).toBeGreaterThan(0)
  expect(panels.flat().every((point) => Math.abs(point[2]) < 1e-8)).toBe(true)
})
