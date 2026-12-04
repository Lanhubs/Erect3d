import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  alignLevelElevation,
  removeLevelFromBuilding,
  stairHeadroom,
  validateBuildingCoordination,
} from '../src/domain/buildingCoordination'
import { createSampleLibrary } from '../src/domain/sampleLibrary'
import { BuildingAnalysis } from '../src/features/analysis/BuildingAnalysis'
import { stairOpening } from '../src/geometry/stairs'

const samples = createSampleLibrary()

test('all multi-storey sample buildings satisfy elevation, stair headroom, wall-slab, and site fence coordination', () => {
  for (const sample of samples) {
    const building = sample.project.buildings[0]
    expect(validateBuildingCoordination(building)).toEqual([])
  }
})

test('adjusting floor datum resyncs upper stair openings, removes deleted-floor openings, and detects defects', () => {
  const project = structuredClone(samples.find((s) => s.id === 'apartment')!.project)
  const building = project.buildings[0]
  const ground = building.levels[0]
  const firstUpper = building.levels[1]
  const secondUpper = building.levels[2]
  const stair = ground.stairs![0]

  expect(alignLevelElevation(building, firstUpper.id, 3.6, true)).toBe(true)
  expect(firstUpper.elevation).toBeCloseTo(3.6)
  expect(secondUpper.elevation).toBeCloseTo(6.8)

  const expectedOpening = stairOpening(stair, building.levels)
  const updatedOpening = firstUpper.slabs![0].openings.find((op) => op.id === stair.openingId)!
  expect(updatedOpening).toBeDefined()
  expectedOpening.forEach((pt, idx) => {
    expect(updatedOpening.polygon[idx].x).toBeCloseTo(pt.x)
    expect(updatedOpening.polygon[idx].z).toBeCloseTo(pt.z)
  })
  expect(stairHeadroom(stair, building.levels).minClearance).toBe(Infinity)

  // Shrinking the slab stair opening blocks stair headroom under the upper slab soffit
  const shrunk = structuredClone(project)
  const shrunkUpper = shrunk.buildings[0].levels[1]
  shrunkUpper.slabs![0].openings = []
  expect(
    stairHeadroom(shrunk.buildings[0].levels[0].stairs![0], shrunk.buildings[0].levels).minClearance,
  ).toBeLessThan(1.98)
  expect(validateBuildingCoordination(shrunk.buildings[0]).some((i) => i.kind === 'headroom')).toBe(true)

  // Wall exceeding upper slab underside flags a wall-slab clash
  const clash = structuredClone(project)
  clash.buildings[0].levels[0].walls[0].height = 4.2
  expect(validateBuildingCoordination(clash.buildings[0]).some((i) => i.kind === 'wall-slab-clash')).toBe(
    true,
  )

  // Compressing storey gap flags elevation issue
  const compressed = structuredClone(project)
  compressed.buildings[0].levels[1].elevation = 1.5
  expect(validateBuildingCoordination(compressed.buildings[0]).some((i) => i.kind === 'elevation')).toBe(true)

  // Deleting an intermediate level strips dangling stairs and slab openings
  removeLevelFromBuilding(building, secondUpper.id)
  expect(building.levels).toHaveLength(2)
  expect(firstUpper.stairs).toHaveLength(0)

  const html = renderToStaticMarkup(<BuildingAnalysis building={building} active={ground} unit="m" />)
  expect(html).toContain('Multi-storey coordination')
})
