import type { CadEntity } from './dxf-geometry'
import type { CadPoint } from './types'
import { extentOf } from './measure'
import { groupNear } from './spatial'

export type Layout = {
  index: number
  entities: CadEntity[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

type Box = { minX: number; minY: number; maxX: number; maxY: number }

const boxOf = (entity: CadEntity): Box | null => {
  // A solid face is read by the vector path only, so it never moves the page the raster draws.
  if (entity.type === '3DFACE') return null
  if (entity.text !== undefined)
    return entity.textAt
      ? { minX: entity.textAt.x, minY: entity.textAt.y, maxX: entity.textAt.x, maxY: entity.textAt.y }
      : null
  return extentOf(entity.points)
}

const area = (box: Box) => Math.max(0, box.maxX - box.minX) * Math.max(0, box.maxY - box.minY)

/**
 * A sheet may hold several plans. Geometry that never joins another part of the sheet belongs to
 * a different plan, so each becomes a page of its own rather than one squashed raster.
 */
export function segment(entities: CadEntity[]): Layout[] {
  if (entities.length < 2) return single(entities)
  const boxes = entities.map(boxOf)
  const present = boxes.filter(Boolean) as Box[]
  if (!present.length) return single(entities)
  const sheet = present.reduce(
    (box, current) => ({
      minX: Math.min(box.minX, current.minX),
      minY: Math.min(box.minY, current.minY),
      maxX: Math.max(box.maxX, current.maxX),
      maxY: Math.max(box.maxY, current.maxY),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  )
  const extent = Math.max(sheet.maxX - sheet.minX, sheet.maxY - sheet.minY)
  const tolerance = extent * 0.03
  // Only the entities that lie near one another can belong to the same plan, so the sheet is
  // indexed by where each entity stands instead of being compared with everything on it.
  const roots = groupNear(boxes, tolerance)
  const buckets = new Map<number, { entities: CadEntity[]; boxes: Box[]; first: number }>()
  entities.forEach((entity, index) => {
    const root = roots[index]
    const bucket = buckets.get(root) || { entities: [], boxes: [], first: index }
    bucket.entities.push(entity)
    const box = boxes[index]
    if (box) bucket.boxes.push(box)
    buckets.set(root, bucket)
  })
  const sheetArea = area(sheet)
  const layouts = [...buckets.values()]
    .map((bucket) => {
      const bounds = bucket.boxes.reduce(
        (box, current) => ({
          minX: Math.min(box.minX, current.minX),
          minY: Math.min(box.minY, current.minY),
          maxX: Math.max(box.maxX, current.maxX),
          maxY: Math.max(box.maxY, current.maxY),
        }),
        { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
      )
      return { entities: bucket.entities, bounds, area: area(bounds), first: bucket.first }
    })
    .filter(
      (candidate) =>
        candidate.entities.length >= 4 &&
        candidate.area >= sheetArea * 0.04 &&
        candidate.area <= sheetArea * 0.92,
    )
    .sort((a, b) => b.bounds.maxY - a.bounds.maxY || a.bounds.minX - b.bounds.minX || a.first - b.first)
  if (layouts.length < 2) return single(entities)
  return layouts.map((layout, index) => ({
    index: index + 1,
    entities: layout.entities,
    bounds: layout.bounds,
  }))
}

function single(entities: CadEntity[]): Layout[] {
  const points: CadPoint[] = []
  for (const entity of entities) {
    if (entity.type === '3DFACE') continue
    if (entity.textAt) points.push(entity.textAt)
    points.push(...entity.points)
  }
  const bounds = extentOf(points) || { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  return [{ index: 1, entities, bounds }]
}
