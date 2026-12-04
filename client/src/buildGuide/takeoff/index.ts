import type { Building } from '../../domain/types'
import { buildingQuantities, polygonArea } from '../../geometry/quantities'
import { distance, roomArea } from '../../geometry/math'
import { effectiveRoofSections } from '../../domain/roofCoverage'
import type { MaterialLine } from '../types'
import { boxOf, wallRows, type WallRow } from './walls'

export type { OpeningRow, WallRow } from './walls'

export type RoomRow = { name: string; area: number; levelName: string; wet: boolean }
export type Takeoff = {
  storeys: number
  floorArea: number
  grossArea: number
  footprint: number
  wallArea: number
  wallAreaExterior: number
  wallAreaInterior: number
  openingArea: number
  doors: number
  windows: number
  perimeter: number
  roofArea: number
  roofShape: string
  roofMaterial: string
  roofPitch: number
  wallLength: number
  footingLength: number
  exteriorFootingLength: number
  interiorFootingLength: number
  stairs: number
  columns: number
  fenceLength: number
  fenceHeight: number
  walls: WallRow[]
  rooms: RoomRow[]
  bathrooms: number
  kitchens: number
  heights: number[]
}

export const isWetRoom = (name: string) => /bath|toilet|shower|\bwc\b|kitchen|laundry|utility/i.test(name)

export function takeoff(building: Building): Takeoff {
  const levels = building.levels,
    totals = buildingQuantities(building)
  const walls = levels.flatMap((level) => wallRows(level, level.name, boxOf(level.walls)))
  const ground = levels[0]
  const groundBox = boxOf(ground.walls)
  const groundSlab = (ground.slabs ?? []).reduce((sum, slab) => sum + polygonArea(slab.polygon), 0)
  const exterior = walls.filter((row) => row.side === 'exterior'),
    interior = walls.filter((row) => row.side === 'interior')
  const sum = (rows: WallRow[], key: 'netArea' | 'length') => rows.reduce((total, row) => total + row[key], 0)
  const roofSections = effectiveRoofSections(building)
  const roof = roofSections[0]?.roof ?? ground.roof ?? building.roof
  const rooms = levels.flatMap((level) =>
    level.rooms.map((room) => ({
      name: room.name,
      area: roomArea(room),
      levelName: level.name,
      wet: isWetRoom(room.name || (room.category ?? '')),
    })),
  )
  return {
    storeys: levels.length,
    floorArea: totals.floorArea,
    grossArea: totals.slabArea,
    footprint: groundSlab > 0 ? groundSlab : groundBox ? groundBox.width * groundBox.depth : 0,
    wallArea: sum(walls, 'netArea'),
    wallAreaExterior: sum(exterior, 'netArea'),
    wallAreaInterior: sum(interior, 'netArea'),
    openingArea: walls.reduce(
      (total, row) => total + row.openings.reduce((sum, o) => sum + o.width * o.height, 0),
      0,
    ),
    doors: totals.doors,
    windows: totals.windows,
    perimeter: groundBox ? 2 * (groundBox.width + groundBox.depth) : 0,
    roofArea: totals.roofArea,
    roofShape: roof?.shape ?? 'none',
    roofMaterial: roof?.material ?? 'standing-seam',
    roofPitch: roof?.pitch ?? 0,
    wallLength: sum(walls, 'length'),
    footingLength: sum(
      walls.filter((row) => row.levelName === ground.name),
      'length',
    ),
    exteriorFootingLength: sum(
      exterior.filter((row) => row.levelName === ground.name),
      'length',
    ),
    interiorFootingLength: sum(
      interior.filter((row) => row.levelName === ground.name),
      'length',
    ),
    stairs: totals.stairs,
    columns: totals.columns,
    fenceLength:
      building.siteFence && building.siteFence.enabled !== false
        ? building.siteFence.segments.reduce(
            (total, segment) => total + distance(segment.start, segment.end),
            0,
          )
        : 0,
    fenceHeight: building.siteFence?.height ?? 0,
    walls,
    rooms,
    bathrooms: rooms.filter((room) => room.wet && /bath|toilet|shower|\bwc\b/i.test(room.name)).length,
    kitchens: rooms.filter((room) => /kitchen/i.test(room.name)).length,
    heights: levels.map(
      (level) => level.floorToFloorHeight ?? Math.max(2.7, ...level.walls.map((wall) => wall.height)),
    ),
  }
}

/** Exterior walls always need a trench; interior partitions only when the ground floor is on grade. */
export const footingLengthFor = (t: Takeoff, groundFloorOnGrade: boolean) =>
  t.exteriorFootingLength + (groundFloorOnGrade ? t.interiorFootingLength : 0)

export const material = (label: string, quantity: number, unit: string, note?: string): MaterialLine => ({
  label,
  quantity,
  unit,
  note,
})
