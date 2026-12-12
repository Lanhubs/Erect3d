import { expect, test } from 'bun:test'
import { compactMeasurements, expandReconstruction } from '../src/modules/ai/compact-reconstruction'
import { isMeasuredWall } from '../src/modules/ai/measurement-reference'
import type { Candidate } from '../src/contracts/analysis'

const wall = (id: string, y: number): Candidate => ({
  id,
  kind: 'wall',
  points: [
    { x: 0.1, y },
    { x: 0.9, y },
  ],
  thickness: 0.01,
  evidence: `wall ${id}`,
  confidence: 0.8,
  uncertainties: [],
  needsReview: true,
})

// The measured walls and the vector walls are interleaved on purpose: the reference numbers the
// model sees must count only the measured ones.
const measurements: Candidate[] = [
  wall('cv_edge_1', 0.2),
  wall('vx_w_1', 0.4),
  wall('cv_edge_2', 0.6),
  wall('vx_w_2', 0.8),
]

const reading = (extra: Record<string, unknown> = {}) => ({
  buildingType: 'house',
  footprint: [
    [0.1, 0.2],
    [0.9, 0.2],
    [0.9, 0.8],
    [0.1, 0.8],
  ],
  walls: [],
  openings: [],
  rooms: [],
  columns: [],
  stairs: [],
  fixtures: [],
  warnings: [],
  classification: 'wall-refs-v1',
  wallRefs: [1],
  ...extra,
})

test('the wall-reference array the model reads counts only the measured walls', () => {
  const compact = compactMeasurements(measurements)
  expect(compact.length).toBe(2)
  expect(measurements.filter(isMeasuredWall).map((item) => item.id)).toEqual(['cv_edge_1', 'cv_edge_2'])
  expect(compact[0][0]).toBe(0)
  expect(compact[1][0]).toBe(1)
})

test('a vector wall never takes a place in the reference array', () => {
  const expanded = expandReconstruction(reading(), measurements)
  const walls = expanded.candidates.filter((item) => item.kind === 'wall')
  expect(walls.map((item) => item.id)).toEqual(['cv_edge_2'])
  expect(walls[0].evidence).toContain('Native source stroke')
})

test('the reference numbers still address the measured walls when vector walls are present', () => {
  const expanded = expandReconstruction(reading({ wallRefs: [0, 1] }), measurements)
  const ids = expanded.candidates.filter((item) => item.kind === 'wall').map((item) => item.id)
  expect(ids).toEqual(['cv_edge_1', 'cv_edge_2'])
  expect(expanded.dispositions?.map((entry) => entry.candidateId)).toEqual(['cv_edge_1', 'cv_edge_2'])
})

test('a vector wall the reading keeps is a candidate of its own id', () => {
  const expanded = expandReconstruction(reading({ vectorRefs: ['vx_w_2'] }), measurements)
  const kept = expanded.candidates.find((item) => item.id === 'vx_w_2')
  expect(kept?.kind).toBe('wall')
  expect(kept?.needsReview).toBe(true)
  expect(kept?.confidence).toBe(0.8)
})

test('an opening names its host by vector id or by measured reference', () => {
  const expanded = expandReconstruction(
    reading({
      wallRefs: [0, 1],
      vectorRefs: ['vx_w_1'],
      openings: [
        { id: 'op_1', points: [[0.5, 0.4]], kind: 'door', wallId: 'vx_w_1' },
        { id: 'op_2', points: [[0.5, 0.2]], kind: 'window', wallRef: 0 },
      ],
    }),
    measurements,
  )
  const doors = expanded.candidates.filter((item) => item.kind === 'door')
  const windows = expanded.candidates.filter((item) => item.kind === 'window')
  expect(doors[0].wallId).toBe('vx_w_1')
  expect(windows[0].wallId).toBe('cv_edge_1')
  const hosts = new Set(expanded.candidates.map((item) => item.id))
  expect(hosts.has('vx_w_1')).toBe(true)
  expect(hosts.has('cv_edge_1')).toBe(true)
})

test('an opening that names a host nobody drew remains unresolved without deleting valid walls', () => {
  const expanded = expandReconstruction(
    reading({ openings: [{ id: 'op_1', points: [[0.5, 0.4]], kind: 'door', wallRef: 9 }] }),
    measurements,
  )
  expect(expanded.candidates.some((candidate) => candidate.kind === 'wall')).toBe(true)
  expect(expanded.candidates.find((candidate) => candidate.id === 'op_1')?.wallId).toBeUndefined()
  expect(expanded.warnings.join(' ')).toContain('unresolved host-wall reference')
})

test('every open question the drawing left reaches the understanding', () => {
  const expanded = expandReconstruction(
    reading({
      ambiguities: [
        {
          id: 'amb_1',
          question: 'Is the bay a room or a corridor?',
          chosen: 'corridor',
          reason: 'It connects two doors and carries no label.',
        },
      ],
    }),
    measurements,
  )
  expect(expanded.understanding?.ambiguities).toEqual([
    {
      id: 'amb_1',
      question: 'Is the bay a room or a corridor?',
      chosen: 'corridor',
      reason: 'It connects two doors and carries no label.',
    },
  ])
})
