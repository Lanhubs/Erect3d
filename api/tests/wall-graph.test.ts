import { expect, test } from 'bun:test'
import type { Candidate } from '../src/contracts/analysis'
import { canonicalizeWallIntersections } from '../src/modules/ai/wall-graph'
import { reconcile } from '../src/modules/ai/reconcile'

const scale = { width: 1000, height: 1000, metresPerPixel: 0.01 }
const wall = (id: string, points: [number, number][], thickness?: number): Candidate => ({
  id,
  kind: 'wall',
  points: points.map(([x, y]) => ({ x, y })),
  thickness,
  confidence: 0.9,
  evidence: 'Visible wall',
  uncertainties: [],
  needsReview: true,
})

test('an X junction becomes shared polyline vertices without duplicate wall IDs', () => {
  const result = canonicalizeWallIntersections(
    [wall('horizontal', [[0.1, 0.5], [0.9, 0.5]]), wall('vertical', [[0.5, 0.2], [0.5, 0.8]])],
    scale,
  )
  expect(result.candidates.map((candidate) => candidate.id)).toEqual(['horizontal', 'vertical'])
  expect(result.candidates[0].points).toHaveLength(3)
  expect(result.candidates[1].points).toHaveLength(3)
  expect(result.candidates[0].points[1]).toEqual({ x: 0.5, y: 0.5 })
  expect(result.candidates[1].points[1]).toEqual({ x: 0.5, y: 0.5 })
  expect(result.intersections).toBeGreaterThan(0)
})

test('a near T endpoint is snapped while the continuous host is split once', () => {
  const result = canonicalizeWallIntersections(
    [wall('host', [[0.1, 0.5], [0.9, 0.5]]), wall('return', [[0.5, 0.2], [0.5, 0.498]])],
    scale,
  )
  expect(result.candidates[0].points).toHaveLength(3)
  expect(result.candidates[1].points.at(-1)).toEqual({ x: 0.5, y: 0.5 })
  expect(result.candidates[1].points).toHaveLength(2)
})

test('distinct parallel partitions are never merged or split', () => {
  const source = [
    wall('left', [[0.4, 0.1], [0.4, 0.9]]),
    wall('right', [[0.43, 0.1], [0.43, 0.9]]),
  ]
  const result = canonicalizeWallIntersections(source, scale)
  expect(result.candidates).toEqual(source)
  expect(result.intersections).toBe(0)
})

test('measured and AI duplicate spans collapse before junction canonicalization', () => {
  const result = reconcile(
    [],
    [
      {
        coordinatesVersion: 1,
        coordinateSystem: 'normalized-image-top-left',
        candidates: [
          wall('cv_wall_1', [[0.1, 0.5], [0.9, 0.5]]),
          wall('ai_duplicate', [[0.1, 0.5], [0.9, 0.5]]),
          wall('partition', [[0.5, 0.2], [0.5, 0.8]]),
        ],
        warnings: [],
      },
    ],
    'structure',
    scale,
  )
  const walls = result.candidates.filter((candidate) => candidate.kind === 'wall')
  expect(walls).toHaveLength(2)
  expect(walls.every((candidate) => candidate.points.length === 3)).toBe(true)
  expect(result.dispositions).toEqual([])
})
