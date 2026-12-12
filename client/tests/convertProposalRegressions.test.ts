import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import { newSlab } from '../src/domain/levels'
import type { AnalysisInput, Candidate } from '../../api/src/contracts/analysis'
import { convertProposal } from '../src/intelligence/convertProposal'
import { snapWallEndpoints } from '../src/intelligence/convertGeometry'
import { acceptInterpretation } from '../src/domain/acceptInterpretation'
import { rebuildImportedRoof } from '../src/domain/roofDesign'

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

const door = (
  id: string,
  wallId: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Candidate => ({
  ...base,
  id,
  kind: 'door',
  wallId,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
})

function inputFor(levelId: string, metresPerPixel = 0.01): AnalysisInput {
  return {
    sourceAssetId: 'asset',
    sourceId: 'source',
    levelId,
    calibration: { a: { x: 0, z: 0 }, b: { x: 1000, z: 0 }, knownMetres: 10, metresPerPixel },
    options: { mode: 'full', complex: false, purpose: 'rebuild', cloudConsent: true },
    deterministicCandidates: [],
  }
}

const room = (id: string, label: string, x1: number, y1: number, x2: number, y2: number): Candidate => ({
  ...base,
  id,
  kind: 'room',
  label,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
  ],
})

const window = (
  id: string,
  wallId: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Candidate => ({
  ...base,
  id,
  kind: 'window',
  wallId,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
})

const stair = (id: string, x1: number, y1: number, x2: number, y2: number): Candidate => ({
  ...base,
  id,
  kind: 'stair',
  treadCount: 6,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
  ],
})

function emptyLevel(project: ReturnType<typeof fixtureProject>) {
  const level = project.buildings[0].levels[0]
  level.walls = []
  level.doors = []
  level.windows = []
  level.passages = []
  level.rooms = []
  level.slabs = []
  level.stairGuides = []
  return level
}

test('duplicate-wall alias remap keeps hosted openings on the surviving wall', () => {
  const project = fixtureProject('Duplicate wall alias'),
    level = project.buildings[0].levels[0]
  level.walls = []
  level.doors = []
  level.windows = []
  level.passages = []
  level.rooms = []
  level.slabs = []
  const doorOnDup = door('dup-door', 'wall-a', 0.45, 0.1, 0.55, 0.1)
  const result = convertProposal(
    project,
    inputFor(level.id),
    'analysis',
    [
      wall('wall-a', 0.1, 0.1, 0.9, 0.1),
      wall('wall-b', 0.2, 0.1, 0.8, 0.1),
      doorOnDup,
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  // One wall survives; convertProposal assigns preview_N IDs.
  expect(placed.walls).toHaveLength(1)
  const survivor = placed.walls[0].id
  expect(survivor).toBe('preview_0')
  // The door hosted on the duplicate wall is remapped to the survivor.
  expect(placed.doors).toHaveLength(1)
  expect(placed.doors[0].wallId).toBe(survivor)
  expect(
    result.warnings.some((w) => w.includes('Duplicate wall') && w.includes('merged into wall-a')),
  ).toBe(true)
})

test('invalid opening width is skipped with a warning', () => {
  const project = fixtureProject('Invalid opening'),
    level = project.buildings[0].levels[0]
  level.walls = []
  level.doors = []
  level.windows = []
  level.passages = []
  level.rooms = []
  level.slabs = []
  const result = convertProposal(
    project,
    inputFor(level.id),
    'analysis',
    [
      wall('wall-a', 0.1, 0.1, 0.9, 0.1),
      door('tiny-door', 'wall-a', 0.49, 0.1, 0.51, 0.1),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.doors).toHaveLength(0)
  expect(
    result.warnings.some((w) => w.includes('tiny-door') && w.includes('not plausible')),
  ).toBe(true)
})

test('solid-first/holed-second slab dedupe carries openings into the survivor', () => {
  const project = fixtureProject('Slab dedupe openings'),
    level = project.buildings[0].levels[0]
  const polygon = [
    { x: 1, z: 1 },
    { x: 9, z: 1 },
    { x: 9, z: 7 },
    { x: 1, z: 7 },
  ]
  const opening = {
    id: 'shaft-1',
    polygon: [
      { x: 4, z: 4 },
      { x: 6, z: 4 },
      { x: 6, z: 6 },
      { x: 4, z: 6 },
    ],
  }
  const first = { ...newSlab(polygon), id: 'slab-a' }
  const second = { ...newSlab(polygon), id: 'slab-b', openings: [opening] }
  level.slabs = [first, second]
  const input = inputFor(level.id)
  const result = convertProposal(project, input, 'analysis', [], { width: 1000, height: 1000 })
  const placed = result.document.buildings[0].levels[0]
  expect(placed.slabs).toHaveLength(1)
  expect(placed.slabs[0].id).toBe('slab-a')
  expect(placed.slabs[0].openings).toHaveLength(1)
  expect(placed.slabs[0].openings[0].id).toBe('shaft-1')
  expect(
    result.warnings.some((w) => w.includes('Duplicate slab slab-b') && w.includes('openings are combined')),
  ).toBe(true)
})

test('snapWallEndpoints does not collapse both ends of one wall into a single junction', () => {
  // A short return (10-11) shares its end with a long wall (00-01).
  // Snapping both ends of the short return to the same corner cluster would collapse it.
  const walls = [
    { id: 'a', start: { x: 0, z: 0 }, end: { x: 10, z: 0 } },
    { id: 'b', start: { x: 10, z: 0 }, end: { x: 10, z: 1 } },
    { id: 'c', start: { x: 10, z: 1 }, end: { x: 10.02, z: 1 } }, // near-duplicate end of b
  ]
  const snapped = snapWallEndpoints(walls, 0.08)
  // Wall b must keep two distinct endpoints; both ends must not snap to the same point.
  const bStart = snapped.get(2)!
  const bEnd = snapped.get(3)!
  expect(Math.hypot(bStart.x - bEnd.x, bStart.z - bEnd.z)).toBeGreaterThan(0.001)
})

test('repeated non-replace acceptance does not stack duplicate walls or openings', () => {
  const project = fixtureProject('Repeated acceptance')
  const levelId = project.buildings[0].levels[0].id
  const walls = [
    { id: 'w1', start: { x: 0, z: 0 }, end: { x: 10, z: 0 }, thickness: 0.2, height: 2.9, material: 'plaster' },
    { id: 'w2', start: { x: 10, z: 0 }, end: { x: 10, z: 10 }, thickness: 0.2, height: 2.9, material: 'plaster' },
  ]
  const openings = [
    { id: 'o1', choice: 'door' as const, firstId: 'w1', secondId: 'w2', width: 0.9 },
  ]
  const details = []
  const first = acceptInterpretation(project, levelId, walls, openings, details, false)
  const before = structuredClone(first)
  const second = acceptInterpretation(first, levelId, walls, openings, details, false)
  const level = second.buildings[0].levels.find((l) => l.id === levelId)!
  expect(level.walls).toHaveLength(before.buildings[0].levels.find((l) => l.id === levelId)!.walls.length)
  expect(level.doors).toHaveLength(before.buildings[0].levels.find((l) => l.id === levelId)!.doors.length)
  expect(second).toEqual(before)
})

test('multi-room roof produces one roof section per explicit slab footprint', () => {
  const project = fixtureProject('Multi-room roof')
  const building = project.buildings[0]
  const level = building.levels[0]
  level.slabs = [
    {
      ...newSlab([
        { x: 0, z: 0 },
        { x: 12, z: 0 },
        { x: 12, z: 10 },
        { x: 0, z: 10 },
      ]),
      id: 'slab-house',
      autoFromWalls: false,
    },
    {
      ...newSlab([
        { x: 14, z: 0 },
        { x: 22, z: 0 },
        { x: 22, z: 8 },
        { x: 14, z: 8 },
      ]),
      id: 'slab-garage',
      autoFromWalls: false,
    },
  ]
  building.roofSections = []
  rebuildImportedRoof(building, level)
  expect(building.roofSections).toHaveLength(2)
  const house = building.roofSections.find((s) => s.name === 'Building roof 1')!
  const garage = building.roofSections.find((s) => s.name === 'Building roof 2')!
  expect(house.levelId).toBe(level.id)
  expect(garage.levelId).toBe(level.id)
  expect(house.automatic).toBe(true)
  expect(garage.automatic).toBe(true)
  expect(house.footprint.length).toBeGreaterThanOrEqual(3)
  expect(garage.footprint.length).toBeGreaterThanOrEqual(3)
})

test('collinear garage piers are bridged into one wall with a sectional garage door', () => {
  const project = fixtureProject('Garage bridging')
  const level = emptyLevel(project)
  const result = convertProposal(
    project,
    inputFor(level.id, 0.04),
    'analysis',
    [
      wall('left-pier', 0.04, 0.532, 0.079, 0.532),
      wall('right-pier', 0.161, 0.532, 0.36, 0.532),
      door('garage-door', 'wrong-host', 0.08, 0.532, 0.16, 0.532),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.walls).toHaveLength(1)
  expect(placed.doors).toHaveLength(1)
  expect(placed.doors[0].style).toBe('sectional')
  expect(placed.doors[0].material).toBe('metal')
  expect(placed.doors[0].width).toBeCloseTo(3.2, 5)
  expect(placed.doors[0].wallId).toBe(placed.walls[0].id)
  expect(result.warnings.some((w) => w.includes('garage-door') && w.includes('bridged'))).toBe(true)
})

test('distant unsupported piers are not bridged into an invented wall run', () => {
  const project = fixtureProject('Unsupported garage gap')
  const level = emptyLevel(project)
  const result = convertProposal(
    project,
    inputFor(level.id, 0.04),
    'analysis',
    [
      wall('left-pier', 0.04, 0.532, 0.06, 0.532),
      wall('right-pier', 0.34, 0.532, 0.36, 0.532),
      door('garage-door', 'wrong-host', 0.08, 0.532, 0.16, 0.532),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.walls).toHaveLength(2)
  expect(placed.doors).toHaveLength(0)
})

test('a door between two labelled rooms can infer their shared partition, never an exterior edge', () => {
  const project = fixtureProject('Shared room partition')
  const level = emptyLevel(project)
  const result = convertProposal(
    project,
    inputFor(level.id, 0.04),
    'analysis',
    [
      room('foyer', 'Foyer', 0.65, 0.6, 0.75, 0.75),
      room('office', 'Office', 0.75, 0.6, 0.85, 0.75),
      door('office-door', 'missing-wall', 0.75, 0.65, 0.75, 0.68),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.walls).toHaveLength(1)
  expect(placed.walls[0].kind).toBe('partition')
  expect(placed.doors).toHaveLength(1)
  expect(placed.doors[0].wallId).toBe(placed.walls[0].id)
  expect(placed.rooms.map((room) => room.name).sort()).toEqual(['Foyer', 'Office'])
  expect(result.warnings.some((w) => w.includes('office-door') && w.includes('bridged'))).toBe(true)
})

test('a labelled room overhanging an interior wall is trimmed instead of overlapping the next room', () => {
  const project = fixtureProject('Room overhang')
  const level = emptyLevel(project)
  const result = convertProposal(
    project,
    inputFor(level.id, 0.04),
    'analysis',
    [
      wall('garage-wall', 0.354, 0.2, 0.354, 0.5),
      room('porch', 'Covered Porch', 0.315, 0.18, 0.42, 0.27),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.rooms).toHaveLength(1)
  expect(placed.rooms[0].name).toBe('Covered Porch')
  const wallX = 0.354 * 1000 * 0.04
  for (const point of placed.rooms[0].polygon) expect(point.x).toBeGreaterThanOrEqual(wallX - 1e-6)
  expect(result.warnings.some((w) => w.includes('porch') && w.includes('trimmed'))).toBe(true)
})

test('a window traced off its declared wall is snapped back instead of dropped', () => {
  const project = fixtureProject('Off-wall window')
  const level = emptyLevel(project)
  const result = convertProposal(
    project,
    inputFor(level.id, 0.04),
    'analysis',
    [
      wall('bedroom-wall', 0.802, 0.275, 0.946, 0.275),
      window('bedroom-window', 'bedroom-wall', 0.85, 0.228, 0.92, 0.228),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.windows).toHaveLength(1)
  expect(placed.windows[0].wallId).toBe(placed.walls[0].id)
  expect(placed.windows[0].width).toBeCloseTo(2.8, 5)
  expect(result.warnings.some((w) => w.includes('bedroom-window') && w.includes('snapped to declared host'))).toBe(
    true,
  )
})

test('tread lines inside a recognised stair footprint are not erected as parallel walls', () => {
  const project = fixtureProject('Stair treads')
  const level = emptyLevel(project)
  const result = convertProposal(
    project,
    inputFor(level.id, 0.04),
    'analysis',
    [
      stair('main-stair', 0.38, 0.38, 0.48, 0.52),
      wall('tread-1', 0.4, 0.4, 0.4, 0.5),
      wall('tread-2', 0.42, 0.4, 0.42, 0.5),
      wall('tread-3', 0.44, 0.4, 0.44, 0.5),
      wall('tread-4', 0.46, 0.4, 0.46, 0.5),
    ],
    { width: 1000, height: 1000 },
  )
  const placed = result.document.buildings[0].levels[0]
  expect(placed.walls).toHaveLength(0)
  expect(placed.stairGuides).toHaveLength(1)
  expect(result.warnings.some((w) => w.includes('main-stair') && w.includes('tread lines'))).toBe(true)
  // Stair treads were intentionally consumed as stair geometry, not lost walls.
  expect(result.skipped).toEqual([])
})

