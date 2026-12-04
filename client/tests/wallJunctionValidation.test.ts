import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import type { Point, Wall } from '../src/domain/types'
import { validateWallGeometry } from '../src/geometry/junctions'

const wall = (id: string, start: Point, end: Point, over: Partial<Wall> = {}): Wall => ({
  id,
  start,
  end,
  thickness: 0.2,
  height: 2.7,
  material: 'plaster',
  ...over,
})
const empty = { doors: [], windows: [], passages: [] }

test('the rectangular authored building has no overlapping wall volumes', () => {
  const level = fixtureProject().buildings[0].levels[0]
  expect(validateWallGeometry(level)).toEqual([])
})

test('an L-shaped outline resolves every internal and external corner', () => {
  const points = [
    { x: 0, z: 0 },
    { x: 8, z: 0 },
    { x: 8, z: 4 },
    { x: 4, z: 4 },
    { x: 4, z: 8 },
    { x: 0, z: 8 },
  ]
  const walls = points.map((start, index) =>
    wall(`w${index}`, start, points[(index + 1) % points.length], { kind: 'exterior' }),
  )
  expect(validateWallGeometry({ walls, ...empty })).toEqual([])
})

test('a T-shaped plan with an internal partition stays disjoint', () => {
  const outline = [
    wall('north', { x: -4, z: -3 }, { x: 4, z: -3 }),
    wall('east', { x: 4, z: -3 }, { x: 4, z: 3 }),
    wall('south', { x: 4, z: 3 }, { x: -4, z: 3 }),
    wall('west', { x: -4, z: 3 }, { x: -4, z: -3 }),
  ]
  const partition = wall(
    'partition',
    { x: 0, z: -3 },
    { x: 0, z: 1 },
    {
      kind: 'partition',
      thickness: 0.12,
    },
  )
  expect(validateWallGeometry({ walls: [...outline, partition], ...empty })).toEqual([])
})

test('the validator proves it detects a genuine coincident-wall defect', () => {
  const a = wall('a', { x: 0, z: 0 }, { x: 4, z: 0 }),
    duplicate = wall('b', { x: 1, z: 0 }, { x: 5, z: 0 })
  const issues = validateWallGeometry({ walls: [a, duplicate], ...empty })
  expect(issues.some((issue) => issue.kind === 'overlap')).toBe(true)
})
