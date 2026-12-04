import { expect, test } from 'bun:test'
import { suggestRoofForm } from '../src/domain/roofForm'
import { repairImportedRoofs, generatedRoof } from '../src/domain/roofDesign'
import type { Building, Level } from '../src/domain/types'

const long = { width: 14, depth: 8, reentrant: false },
  square = { width: 10, depth: 9, reentrant: false },
  concave = { width: 14, depth: 9, reentrant: true }

test('a stated roof form wins over what the footprint would imply', () => {
  const roof = suggestRoofForm({
    intent: { form: 'gable', ridge: 'short-axis', pitchDegrees: 28 },
    typology: 'house',
    storeys: 2,
    footprint: square,
  })
  expect(roof.shape).toBe('gable')
  expect(roof.pitch).toBe(28)
  expect(roof.ridgeDirection).toBe('z')
})
test('a flat typology stays flat and a long single-storey plan takes a gable', () => {
  const office = suggestRoofForm({ typology: 'office', storeys: 3, footprint: long })
  expect(office.shape).toBe('hidden')
  expect(office.material).toBe('membrane')
  expect(office.pitch).toBe(0)
  const house = suggestRoofForm({ typology: 'house', storeys: 1, footprint: long })
  expect(house.shape).toBe('gable')
  expect(house.pitch).toBeGreaterThanOrEqual(18)
  expect(house.pitch).toBeLessThanOrEqual(32)
  expect(house.overhang).toBeGreaterThanOrEqual(0.35)
  expect(house.overhang).toBeLessThanOrEqual(0.6)
})
test('a square plan and a re-entrant plan are covered by a hip', () => {
  expect(suggestRoofForm({ typology: 'house', storeys: 1, footprint: square }).shape).toBe('hip')
  expect(suggestRoofForm({ typology: 'house', storeys: 1, footprint: concave }).shape).toBe('hip')
})
test('the ridge follows the longer axis unless the reading states another', () => {
  const alongX = suggestRoofForm({ typology: 'house', storeys: 1, footprint: long })
  expect(alongX.ridgeDirection).toBeUndefined()
  const turned = suggestRoofForm({
    intent: { form: 'hip', ridge: 'short-axis' },
    typology: 'house',
    storeys: 1,
    footprint: long,
  })
  expect(turned.ridgeDirection).toBe('z')
})
test('a roof the reconstruction generated is repaired after an edit', () => {
  const level: Level = {
    id: 'level-1',
    name: 'Ground floor',
    elevation: 0,
    slabThickness: 0.2,
    walls: [],
    doors: [],
    windows: [],
    rooms: [
      {
        id: 'room-1',
        name: 'Living room',
        polygon: [
          { x: 0, z: 0 },
          { x: 6, z: 0 },
          { x: 6, z: 5 },
          { x: 0, z: 5 },
        ],
        material: 'oak',
      },
    ],
    slabs: [
      {
        id: 'slab-1',
        polygon: [
          { x: 0, z: 0 },
          { x: 8, z: 0 },
          { x: 8, z: 7 },
          { x: 0, z: 7 },
        ],
        thickness: 0.2,
        elevation: 0,
        structuralMaterial: 'reinforced-concrete',
        finishMaterial: 'concrete',
        openings: [],
        autoFromWalls: false,
      },
    ],
  }
  const building: Building = {
    id: 'building-1',
    name: 'House',
    levels: [level],
    roofSections: [
      {
        id: 'roof-1',
        name: 'Building roof',
        levelId: 'level-1',
        footprint: [
          { x: 0, z: 0 },
          { x: 8, z: 0 },
          { x: 8, z: 7 },
          { x: 0, z: 7 },
        ],
        automatic: true,
        followFootprint: true,
        roof: { shape: 'hip', material: 'clay-tile', color: '#5e6970', pitch: 24, overhang: 0.45 },
      },
    ],
  }
  expect(generatedRoof(building.roofSections![0])).toBe(true)
  repairImportedRoofs(building)
  const repaired = building.roofSections![0]
  expect(repaired.name).toBe('Building roof')
  expect(repaired.footprint).toEqual(building.levels[0].slabs![0].polygon)
})
