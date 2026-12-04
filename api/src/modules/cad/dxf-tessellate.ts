import type { CadBounds, CadLabel, CadPoint, CadScene, CadStroke } from './types'
import { describe, type CadEntity } from './dxf-geometry'
import type { PlacedEntity } from './dxf-transform'

function extend(bounds: CadBounds, point: CadPoint) {
  bounds.minX = Math.min(bounds.minX, point.x)
  bounds.minY = Math.min(bounds.minY, point.y)
  bounds.maxX = Math.max(bounds.maxX, point.x)
  bounds.maxY = Math.max(bounds.maxY, point.y)
}

/** Turns placed entities into draw-ready polylines and text, still in drawing units. */
export function tessellate(placed: PlacedEntity[]): CadScene {
  return sceneOf(describe(placed), placed.length)
}

/** The same scene from entities that are already described, so a page draws from its own layout. */
export function sceneOf(entities: CadEntity[], entityCount: number): CadScene {
  const bounds: CadBounds = {
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    },
    strokes: CadStroke[] = [],
    labels: CadLabel[] = []
  for (const entity of entities) {
    // A solid face is read by the vector path only, so the raster stays exactly as it was.
    if (entity.type === '3DFACE') continue
    if (entity.text !== undefined) {
      const label: CadLabel = {
        x: entity.textAt!.x,
        y: entity.textAt!.y,
        height: entity.textHeight!,
        text: entity.text,
      }
      labels.push(label)
      extend(bounds, entity.textAt!)
      continue
    }
    strokes.push({ points: entity.points, closed: entity.closed })
    for (const point of entity.points) extend(bounds, point)
  }
  return { strokes, labels, bounds, entityCount }
}
