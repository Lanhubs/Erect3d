import { expect, test } from 'bun:test'
import { defaultRoof, type RoofShape } from '../src/domain/types'
import { fixtureProject } from '../src/domain/fixture'
import { roofLayout } from '../src/geometry/roof'
import { crossRoofHeightAt } from '../src/geometry/crossRoof'
import { roofClosurePanels, roofHeightAt } from '../src/geometry/roofClosure'
import { FASCIA_THICKNESS, ROOF_THICKNESS, roofEaveHeight } from '../src/geometry/roofSeat'
import { buildingQuantities } from '../src/geometry/quantities'
import { roofSurfaceArea } from '../src/geometry/roofQuantity'
import { newVeranda, verandaCover } from '../src/geometry/veranda'

const bounds = { minX: 0, maxX: 12, minZ: 0, maxZ: 8, top: 2.9 }
const footprint = [
  { x: 0, z: 0 },
  { x: 12, z: 0 },
  { x: 12, z: 8 },
  { x: 0, z: 8 },
]

test('a hip roof soffit seats at the wall top on every supporting side', () => {
  const roof = { ...defaultRoof, shape: 'hip' as const },
    layout = roofLayout(bounds, roof)
  for (const point of [
    { x: 6, z: 0 },
    { x: 12, z: 4 },
    { x: 6, z: 8 },
    { x: 0, z: 4 },
  ])
    expect(roofHeightAt(layout.faces, point)).toBeCloseTo(bounds.top + ROOF_THICKNESS, 8)
  expect(roofClosurePanels([footprint], layout.faces, bounds.top)).toEqual([])
})

test('a gable roof needs infill only at its gable ends, never along its eaves', () => {
  const roof = { ...defaultRoof, shape: 'gable' as const },
    layout = roofLayout(bounds, roof)
  for (const point of [
    { x: 6, z: 0 },
    { x: 6, z: 8 },
  ])
    expect(roofHeightAt(layout.faces, point)).toBeCloseTo(bounds.top + ROOF_THICKNESS, 8)
  const panels = roofClosurePanels([footprint], layout.faces, bounds.top)
  expect(panels.length).toBeGreaterThan(0)
  expect(panels.flat().every((point) => point[0] === 0 || point[0] === 12)).toBe(true)
  expect(panels.flatMap((face) => face.slice(0, 2)).every((point) => point[1] === bounds.top)).toBe(true)
})

test('gable trim includes both raked ends while hip trim stays at the eaves', () => {
  const gable = roofLayout(bounds, { ...defaultRoof, shape: 'gable' })
  expect(gable.barge).toHaveLength(4)
  expect(
    gable
      .barge!.flat()
      .every(
        (point) =>
          point[0] === bounds.minX - defaultRoof.overhang || point[0] === bounds.maxX + defaultRoof.overhang,
      ),
  ).toBe(true)
  expect(gable.barge!.flat().some((point) => point[1] > bounds.top + 1)).toBe(true)
  expect(roofLayout(bounds, defaultRoof).barge ?? []).toEqual([])
  expect(FASCIA_THICKNESS).toBeLessThan(ROOF_THICKNESS)
})

test('butterfly roofs have fascia at their two high outer edges', () => {
  const layout = roofLayout(bounds, { ...defaultRoof, shape: 'butterfly' })
  expect(layout.eaves).toHaveLength(2)
  expect(layout.eaves.flat().every((point) => point[1] > bounds.top)).toBe(true)
})

test('shed, flat and elevated roofs derive their seat from the same build-up', () => {
  const shed = roofLayout(bounds, { ...defaultRoof, shape: 'shed', pitch: 12 })
  expect(roofHeightAt(shed.faces, { x: 6, z: 0 })).toBeCloseTo(bounds.top + ROOF_THICKNESS, 8)
  const flat = roofLayout(bounds, { ...defaultRoof, shape: 'hidden' })
  expect(flat.faces.flat().every((point) => point[1] === bounds.top + ROOF_THICKNESS)).toBe(true)
  const raised = { ...defaultRoof, shape: 'hip' as RoofShape, elevationOffset: 0.4 }
  expect(
    roofEaveHeight(bounds, raised) - roofEaveHeight(bounds, { ...raised, elevationOffset: 0 }),
  ).toBeCloseTo(0.4, 8)
})

test('cross roofs also meet their supporting wall line at the main eaves', () => {
  for (const shape of ['cross-gable', 'cross-hip'] as RoofShape[]) {
    const roof = { ...defaultRoof, shape }
    expect(crossRoofHeightAt(bounds, roof, 0, 0)).toBeCloseTo(bounds.top + ROOF_THICKNESS, 8)
    expect(crossRoofHeightAt(bounds, roof, 12, 8)).toBeCloseTo(bounds.top + ROOF_THICKNESS, 8)
  }
})

test('a porch roof seats against the host wall on either side of the door', () => {
  const level = fixtureProject().buildings[0].levels[0],
    door = level.doors[0]
  for (const side of ['left', 'right'] as const) {
    door.veranda = { ...newVeranda(level, door), side }
    const cover = verandaCover(level, door)!
    expect(roofHeightAt(roofLayout(cover.bounds, cover.roof).faces, { x: 0, z: 0 })).toBeCloseTo(
      cover.bounds.top + ROOF_THICKNESS,
      8,
    )
  }
})

test('guide quantities use the renderer wall height and footprint clipping', () => {
  const project = fixtureProject(),
    building = project.buildings[0],
    level = building.levels[0]
  level.walls.forEach((wall) => (wall.height = 3.4))
  level.doors = []
  const section = {
    id: 'l-roof',
    name: 'L roof',
    levelId: level.id,
    footprint: [
      { x: 0, z: 0 },
      { x: 12, z: 0 },
      { x: 12, z: 4 },
      { x: 7, z: 4 },
      { x: 7, z: 8 },
      { x: 0, z: 8 },
    ],
    roof: { ...defaultRoof, shape: 'hip' as const },
  }
  building.roofSections = [section]
  expect(buildingQuantities(building).roofArea).toBeCloseTo(
    roofSurfaceArea(section.footprint, section.roof, 3.4, true),
    8,
  )
})
