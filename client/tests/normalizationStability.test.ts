import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import { normalizeProject, newSlab } from '../src/domain/levels'
import { connectStairGuide } from '../src/domain/stairGuides'
import { defaultRoof, type Point } from '../src/domain/types'

const rect = (x: number, z: number, width: number, depth: number): Point[] => [
  { x, z },
  { x: x + width, z },
  { x: x + width, z: z + depth },
  { x, z: z + depth },
]

function projectWithUnresolvedGuide() {
  const project = fixtureProject(),
    ground = project.buildings[0].levels[0]
  ground.walls = []
  ground.doors = []
  ground.windows = []
  ground.rooms = []
  ground.stairGuides = [
    { id: 'guide', polygon: rect(2, 2, 1.1, 6), treadCount: 18, evidence: 'Measured treads' },
  ]
  project.buildings[0].levels.push({
    ...structuredClone(ground),
    id: 'upper',
    elevation: 3,
    stairGuides: [],
    stairs: [],
    slabs: [newSlab(rect(0, 0, 20, 20))],
  })
  return project
}

test('normalization preserves unresolved guides without creating stairs or openings', () => {
  const once = normalizeProject(projectWithUnresolvedGuide()),
    twice = normalizeProject(once),
    [ground, upper] = once.buildings[0].levels

  expect(ground.stairGuides).toEqual([
    { id: 'guide', polygon: rect(2, 2, 1.1, 6), treadCount: 18, evidence: 'Measured treads' },
  ])
  expect(ground.stairs).toEqual([])
  expect(upper.slabs!.flatMap((slab) => slab.openings)).toEqual([])
  expect(twice).toEqual(once)
})

test('an explicit guide connection still works and accepts a caller-supplied stair ID', () => {
  const project = normalizeProject(projectWithUnresolvedGuide()),
    [ground, upper] = project.buildings[0].levels

  expect(connectStairGuide(project, ground.id, 'guide', upper.id, 'straight', false, 'reviewed-stair')).toBeNull()
  expect(ground.stairs).toHaveLength(1)
  expect(ground.stairs![0]).toMatchObject({ id: 'reviewed-stair', guideId: 'guide', toLevelId: upper.id })
  expect(upper.slabs![0].openings[0].id).toBe(ground.stairs![0].openingId)
})

test('generated roof IDs and the normalized project stay stable across repeated loads', () => {
  const project = fixtureProject(),
    building = project.buildings[0],
    level = building.levels[0]
  level.rooms = [rect(0, 0, 4, 8), rect(4, 0, 4, 8)].map((polygon, index) => ({
    id: `room-${index}`,
    name: `Room ${index}`,
    polygon,
    material: 'tile',
  }))
  building.roofSections = level.rooms.map((room, index) => ({
    id: `old-roof-${index}`,
    name: `Plan roof ${index + 1}`,
    levelId: level.id,
    footprint: room.polygon,
    followFootprint: true,
    roof: { ...defaultRoof },
  }))

  const once = normalizeProject(project),
    roofIds = once.buildings[0].roofSections!.map((section) => section.id),
    twice = normalizeProject(once)

  expect(roofIds).toHaveLength(1)
  expect(twice.buildings[0].roofSections!.map((section) => section.id)).toEqual(roofIds)
  expect(twice).toEqual(once)
})
