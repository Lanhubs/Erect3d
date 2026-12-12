import { defaultRoof, uid, type Building, type Level, type Roof } from './types'
import { roofRegions } from '../geometry/roofRegions'

export const generatedRoof = (section: NonNullable<Building['roofSections']>[number]) =>
  section.automatic === true || (section.followFootprint === true && generatedRoofName.test(section.name))

/** The names the importer and the reconstruction give a roof that follows the footprint. */
const generatedRoofName = /^(Plan roof \d+|Building roof( \d+)?)$/

export function rebuildImportedRoof(building: Building, level: Level) {
  if (
    building.architecture?.sourceLevelId === level.id &&
    building.roofSections?.some((section) => section.id === building.architecture!.roofSectionId)
  )
    return
  const previous = (building.roofSections || []).filter(
    (section) => section.levelId === level.id && generatedRoof(section),
  )
  const retained = (building.roofSections || []).filter(
    (section) => section.levelId !== level.id || !generatedRoof(section),
  )
  // A reconstruction covers the whole envelope; the rooms alone would pull its eaves inside.
  // Use every explicit slab so wings and garages get their own roof regions.
  const explicit = (level.slabs || [])
    .filter((slab) => slab.autoFromWalls === false && slab.polygon.length >= 3)
    .map((slab) => slab.polygon)
  const regions = roofRegions(explicit.length ? explicit : level.rooms.map((room) => room.polygon))
  const roof = building.roof || level.roof || defaultRoof
  building.roofSections = [
    ...retained,
    ...regions.map((region, index) => {
      const name = regions.length === 1 ? 'Building roof' : `Building roof ${index + 1}`
      const existing = previous.find((section) => section.name === name) || previous[index]
      return {
        id: existing?.id || uid('roof-section'),
        name,
        levelId: level.id,
        ...region,
        automatic: true,
        followFootprint: true,
        roof: { ...roof },
      }
    }),
  ]
}

export function setBuildingRoof(building: Building, change: Partial<Roof>) {
  repairImportedRoofs(building)
  const top = building.levels.reduce((a, b) => (a.elevation >= b.elevation ? a : b))
  const next = { ...(building.roof || top.roof || defaultRoof), ...change }
  building.roof = next
  top.roof = next
  building.levels.forEach((level) => {
    level.roof = { ...(level.roof || next), ...change }
  })
  building.roofSections?.forEach((section) => {
    section.roof = { ...section.roof, ...change }
  })
}

export function repairImportedRoofs(building: Building) {
  for (const level of building.levels)
    if (
      building.roofSections?.some(
        (section) =>
          section.levelId === level.id && section.followFootprint && generatedRoofName.test(section.name),
      )
    )
      rebuildImportedRoof(building, level)
}
