import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import type { AnalysisInput, Candidate } from '../../api/src/contracts/analysis'
import { convertProposal } from '../src/intelligence/convertProposal'

const base = {
  confidence: 0.9,
  evidence: 'Visible in the source drawing',
  uncertainties: [],
  needsReview: true as const,
}

function setup() {
  const project = fixtureProject('Furniture ordering'),
    level = project.buildings[0].levels[0]
  level.walls = []
  level.doors = []
  level.windows = []
  level.passages = []
  level.rooms = []
  level.slabs = []
  level.columns = []
  level.stairs = []
  level.stairGuides = []
  level.details = []
  level.furniture = []
  const input: AnalysisInput = {
    sourceAssetId: 'asset',
    sourceId: 'source',
    levelId: level.id,
    calibration: { a: { x: 0, z: 0 }, b: { x: 1000, z: 0 }, knownMetres: 10, metresPerPixel: 0.01 },
    alignment: { x: 0, z: 0 },
    options: { mode: 'full', complex: false, purpose: 'rebuild', cloudConsent: true },
    deterministicCandidates: [],
  }
  return { project, level, input }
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

const furniture = (
  id: string,
  type: 'dining-table' | 'dining-chair',
  bounds: [number, number, number, number] = [0.4, 0.4, 0.6, 0.6],
): Candidate => ({
  ...base,
  id,
  kind: 'furniture',
  furnitureType: type,
  points: [
    { x: bounds[0], y: bounds[1] },
    { x: bounds[2], y: bounds[1] },
    { x: bounds[2], y: bounds[3] },
    { x: bounds[0], y: bounds[3] },
  ],
})

test('furniture is placed after rooms are derived from walls, so dining items are never dropped', () => {
  const { project, level, input } = setup()
  const result = convertProposal(
    project,
    input,
    'analysis',
    [
      wall('top', 0.1, 0.1, 0.9, 0.1),
      wall('right', 0.9, 0.1, 0.9, 0.9),
      wall('bottom', 0.9, 0.9, 0.1, 0.9),
      wall('left', 0.1, 0.9, 0.1, 0.1),
      furniture('table', 'dining-table'),
      furniture('chair', 'dining-chair', [0.65, 0.4, 0.75, 0.6]),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.rooms.length).toBeGreaterThan(0)
  expect(placed.furniture?.map((item) => item.type)).toEqual(['dining-table', 'dining-chair'])
  expect(result.warnings.some((warning) => warning.includes('Skipping furniture'))).toBe(false)
})

test('furniture outside valid rooms or floors is not erected as junk geometry', () => {
  const { project, input } = setup()
  const result = convertProposal(
    project,
    input,
    'analysis',
    [furniture('table', 'dining-table'), furniture('chair', 'dining-chair')],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.rooms).toHaveLength(0)
  expect(placed.furniture).toHaveLength(0)
  expect(result.warnings.some((warning) => warning.includes('Outside a complete room or floor footprint'))).toBe(
    true,
  )
})

test('furniture whose oriented footprint crosses a wall is rejected', () => {
  const { project, input } = setup()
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
      furniture('table', 'dining-table'),
    ],
    { width: 1000, height: 1000 },
  )
  expect(result.document.buildings[0].levels[0].furniture).toHaveLength(0)
  expect(result.warnings.some((warning) => warning.includes('Intersects a wall or doorway'))).toBe(true)
})
