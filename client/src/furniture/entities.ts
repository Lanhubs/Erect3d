import { uid, type Level, type Point } from '../domain/types'
import { containsPoint } from '../geometry/polygons'
import { nearestWallOffset, wallSubpath } from '../geometry/math'
import { stairOpening } from '../geometry/stairs'
import { catalogDimensions, catalogVariants, furnitureCatalogEntry } from './catalog'
import {
  blocksDoorSwing,
  collidingFurniture,
  lacksFrontAccess,
  obstructsWindow,
  orientedBox,
} from './validation'
import type { FurnitureObject, FurnitureType } from './types'
export const variants = catalogVariants
export const furnitureDimensions = catalogDimensions
export function newFurniture(level: Level, type: FurnitureType, position: Point): FurnitureObject {
  const meta = furnitureCatalogEntry(type)
  const [width, depth, height] = meta.dimensions
  const object: FurnitureObject = {
    id: uid('furniture'),
    type,
    levelId: level.id,
    position,
    rotation: 0,
    width,
    depth,
    height,
    assetId: meta.variant,
    ...(meta.modelUrl ? { modelUrl: meta.modelUrl } : {}),
  }
  object.roomId = furnitureIssues(object, level).roomId
  return object
}
export const estimatedVariant = (type: FurnitureType, width: number) =>
  variants(type).reduce((best, variant) =>
    Math.abs(furnitureDimensions(type, variant)[0] - width) <
    Math.abs(furnitureDimensions(type, best)[0] - width)
      ? variant
      : best,
  )
export function furnitureFootprint(object: FurnitureObject): Point[] {
  return orientedBox(object.position, object.width, object.depth, object.rotation)
}
function crosses(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)
  return side(a, b, c) * side(a, b, d) < -1e-10 && side(c, d, a) * side(c, d, b) < -1e-10
}
const crossesRing = (a: Point, b: Point, polygon: Point[]) =>
  polygon.some((p, i) => crosses(a, b, p, polygon[(i + 1) % polygon.length]))
export function furnitureIssues(object: FurnitureObject, level: Level, levels: Level[] = [level]) {
  const polygon = furnitureFootprint(object),
    issues: string[] = []
  const room = level.rooms.find((room) => polygon.every((point) => containsPoint(room.polygon, point)))
  const floors = level.slabs?.map((slab) => slab.polygon) || []
  if (!room && !floors.some((floor) => polygon.every((point) => containsPoint(floor, point))))
    issues.push('Outside a complete room or floor footprint')
  const samples = [
    ...polygon,
    object.position,
    ...polygon.map((p, i) => ({
      x: (p.x + polygon[(i + 1) % 4].x) / 2,
      z: (p.z + polygon[(i + 1) % 4].z) / 2,
    })),
  ]
  if (
    level.walls.some(
      (wall) =>
        samples.some((point) => nearestWallOffset(wall, point).distance < wall.thickness / 2 + 0.02) ||
        containsPoint(polygon, wall.start) ||
        containsPoint(polygon, wall.end) ||
        wallSubpath(wall).some((p, i, path) => i > 0 && crossesRing(path[i - 1], p, polygon)),
    )
  )
    issues.push('Intersects a wall or doorway')
  if (
    level.stairs?.some(
      (stair) =>
        stairOpening(stair, levels).some((point) => containsPoint(polygon, point)) ||
        polygon.some((point) => containsPoint(stairOpening(stair, levels), point)),
    )
  )
    issues.push('Obstructs a staircase')
  if (
    level.slabs?.some((slab) =>
      slab.openings.some(
        (opening) =>
          containsPoint(opening.polygon, object.position) ||
          polygon.some((point) => containsPoint(opening.polygon, point)),
      ),
    )
  )
    issues.push('Over a floor opening')
  if (
    ['toilet', 'bathroom-sink', 'bathtub', 'shower'].includes(object.type) &&
    room &&
    !/bath|wc|toilet|wash/i.test(room.name)
  )
    issues.push('Confirm that this room is a bathroom')
  if (collidingFurniture(object, level).length > 0) issues.push('Overlaps existing furniture')
  if (blocksDoorSwing(object, level)) issues.push('Blocks a door swing')
  if (obstructsWindow(object, level)) issues.push('Obstructs a window')
  if (lacksFrontAccess(object, level)) issues.push('Insufficient front clearance')
  return { issues, roomId: room?.id }
}
export const blocksWalking = (type: FurnitureType) =>
  !['bedside-table', 'dining-chair', 'office-chair', 'unknown'].includes(type)
