import type { Intelligence } from '../../contracts/analysis'
import type { Project } from '../../contracts/project'
import type { FloorFinish, Level, MaterialKey } from '../../../../client/src/domain/types'
import { roomFinish } from '../../../../client/src/intelligence/roomFinish'

/** The finish a room's function implies. */
const byCategory: Record<string, MaterialKey> = {
  kitchen: 'porcelain-tile',
  bathroom: 'porcelain-tile',
  laundry: 'porcelain-tile',
  pantry: 'porcelain-tile',
  'utility-room': 'polished-concrete',
  garage: 'polished-concrete',
  'living-room': 'oak',
  'dining-room': 'oak',
  bedroom: 'oak',
  study: 'oak',
  office: 'carpet',
  'meeting-room': 'carpet',
  classroom: 'carpet',
  library: 'carpet',
  lobby: 'marble',
  reception: 'marble',
  balcony: 'tile',
  terrace: 'tile',
  porch: 'tile',
}
/** The finish slab carries a floor finish, not a wall material. */
const floorFinishes: Record<string, FloorFinish> = {
  'polished-concrete': 'polished-concrete',
  'porcelain-tile': 'porcelain-tile',
  tile: 'tile',
  marble: 'marble',
  carpet: 'carpet',
  laminate: 'laminate',
  oak: 'timber',
  timber: 'timber',
  concrete: 'concrete',
}
const civicTypologies = ['office', 'office-tower', 'apartment', 'hotel', 'school', 'hospital', 'public']
/** The storey height the reading stated for this level, if it stated one. */
function statedHeight(level: Level, understanding: Intelligence['understanding']) {
  const heights = understanding?.levelHeights
  if (!heights?.length) return undefined
  const match = heights.find(
    (item) => item.level === level.id || item.level.toLowerCase() === level.name.toLowerCase(),
  )
  if (match) return match.heightMetres
  return heights.length === 1 ? heights[0].heightMetres : undefined
}
/** A wall the user chose keeps its material; a read wall follows its kind. */
function isUserMade(project: Project, id: string) {
  return project.interpretation?.[id]?.origin === 'user-selected'
}
export function applyFinishes(project: Project, level: Level, proposal: Intelligence) {
  const understanding = proposal.understanding,
    height = statedHeight(level, understanding)
  if (height) {
    const previous = level.floorToFloorHeight ?? 3,
      clear = Math.max(1.8, Math.round((height - level.slabThickness) * 100) / 100)
    level.floorToFloorHeight = height
    for (const wall of level.walls)
      if (Math.abs(wall.height - previous) < 0.01 && !isUserMade(project, wall.id)) wall.height = clear
  }
  for (const wall of level.walls) {
    if (isUserMade(project, wall.id)) continue
    if (wall.kind === 'exterior')
      wall.material = civicTypologies.includes(understanding?.buildingType || '') ? 'concrete' : 'brick'
    else if (wall.kind) wall.material = 'plaster'
  }
  level.rooms.forEach((room, index) => {
    if (!isUserMade(project, room.id)) {
      const category = room.category ? byCategory[room.category] : undefined
      room.material = category || roomFinish(room.name)
    }
    if (!room.name?.trim()) room.name = `Space ${index + 1}`
  })
  const finishes = level.rooms
    .filter((room) => room.polygon.length >= 3 && !isUserMade(project, room.id))
    .map((room) => ({
      id: `ai_finish_${room.id}`,
      polygon: room.polygon,
      thickness: 0.005,
      elevation: level.slabThickness + 0.005,
      structuralMaterial: 'concrete' as const,
      finishMaterial: floorFinishes[room.material] || 'tile',
      openings: [],
      autoFromWalls: false,
    }))
  if (finishes.length) {
    level.slabs = [...(level.slabs || []), ...finishes]
  }
  return level
}
