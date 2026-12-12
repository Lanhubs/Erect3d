import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import { newSlab } from '../src/domain/levels'
import type { AnalysisInput, Candidate } from '../../api/src/contracts/analysis'
import { convertProposal } from '../src/intelligence/convertProposal'

const base = {
  confidence: 0.9,
  evidence: 'Visible in the source drawing',
  uncertainties: [],
  needsReview: true as const,
}
const wall = (id: string, x1: number, y1: number, x2: number, y2: number): Candidate => ({
  ...base,
  id,
  kind: 'wall',
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
})
const room = (id: string, name: string): Candidate => ({
  ...base,
  id,
  kind: 'room',
  label: name,
  points: [
    { x: 0.2, y: 0.2 },
    { x: 0.8, y: 0.2 },
    { x: 0.8, y: 0.8 },
    { x: 0.2, y: 0.8 },
  ],
})

test('identical floor slabs from an earlier conversion are merged', () => {
  const project = fixtureProject('Duplicate slabs'),
    level = project.buildings[0].levels[0]
  Object.assign(level, { walls: [], doors: [], windows: [], rooms: [], slabs: [], furniture: [] })
  const polygon = [
      { x: 1, z: 1 },
      { x: 9, z: 1 },
      { x: 9, z: 7 },
      { x: 1, z: 7 },
    ],
    first = { ...newSlab(polygon), id: 'slab-a' },
    second = { ...newSlab(polygon), id: 'slab-b' }
  level.slabs = [first, second]
  const input: AnalysisInput = {
    sourceAssetId: 'asset',
    sourceId: 'source',
    levelId: level.id,
    calibration: { a: { x: 0, z: 0 }, b: { x: 1000, z: 0 }, knownMetres: 10, metresPerPixel: 0.01 },
    options: { mode: 'full', complex: false, purpose: 'rebuild', cloudConsent: true },
    deterministicCandidates: [],
  }
  const result = convertProposal(
    project,
    input,
    'analysis',
    [
      wall('top', 0.1, 0.1, 0.9, 0.1),
      wall('right', 0.9, 0.1, 0.9, 0.7),
      wall('bottom', 0.9, 0.7, 0.1, 0.7),
      wall('left', 0.1, 0.7, 0.1, 0.1),
    ],
    { width: 1000, height: 1000 },
  )
  expect(result.document.buildings[0].levels[0].slabs).toHaveLength(1)
  expect(result.warnings.some((warning) => warning.includes('Duplicate slab slab-b'))).toBe(true)
})

test('a room polygon spanning an interior partition is replaced by the actual enclosed spaces', () => {
  const project = fixtureProject('Room containing partition'),
    level = project.buildings[0].levels[0]
  Object.assign(level, { walls: [], doors: [], windows: [], rooms: [], slabs: [], furniture: [] })
  const input: AnalysisInput = {
    sourceAssetId: 'asset',
    sourceId: 'source',
    levelId: level.id,
    calibration: { a: { x: 0, z: 0 }, b: { x: 1000, z: 0 }, knownMetres: 10, metresPerPixel: 0.01 },
    options: { mode: 'full', complex: false, purpose: 'rebuild', cloudConsent: true },
    deterministicCandidates: [],
  }
  const wholeFloor = room('room-whole', 'Whole floor')
  wholeFloor.points = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ]
  const result = convertProposal(
    project,
    input,
    'analysis',
    [
      wall('top', 0.1, 0.1, 0.9, 0.1),
      wall('right', 0.9, 0.1, 0.9, 0.9),
      wall('bottom', 0.9, 0.9, 0.1, 0.9),
      wall('left', 0.1, 0.9, 0.1, 0.1),
      wall('partition', 0.5, 0.1, 0.5, 0.9),
      wholeFloor,
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.rooms).toHaveLength(2)
  expect(placed.slabs).toHaveLength(2)
  expect(
    result.warnings.some((warning) => warning.includes('spans interior wall partition')),
  ).toBe(true)
})

test('duplicate room polygons produce one room and one finish slab', () => {
  const project = fixtureProject('Room deduplication'),
    level = project.buildings[0].levels[0]
  level.walls = []
  level.doors = []
  level.windows = []
  level.rooms = []
  level.slabs = []
  level.furniture = []
  const input: AnalysisInput = {
    sourceAssetId: 'asset',
    sourceId: 'source',
    levelId: level.id,
    calibration: { a: { x: 0, z: 0 }, b: { x: 1000, z: 0 }, knownMetres: 10, metresPerPixel: 0.01 },
    options: { mode: 'full', purpose: 'rebuild', cloudConsent: true },
    deterministicCandidates: [],
  }
  const result = convertProposal(
    project,
    input,
    'analysis',
    [
      wall('top', 0.1, 0.1, 0.9, 0.1),
      wall('right', 0.9, 0.1, 0.9, 0.9),
      wall('bottom', 0.9, 0.9, 0.1, 0.9),
      wall('left', 0.1, 0.9, 0.1, 0.1),
      room('room-explicit', 'Bedroom'),
      room('room-duplicate', 'Bedroom copy'),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.rooms).toHaveLength(1)
  expect(placed.rooms[0].name).toBe('Bedroom')
  expect(placed.slabs).toHaveLength(1)
  expect(result.warnings.some((warning) => warning.includes('Duplicate room room-duplicate'))).toBe(true)
})
