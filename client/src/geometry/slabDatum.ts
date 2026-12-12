import type { Level, Point, Slab } from '../domain/types'
import { containsPoint } from './polygons'

/**
 * Slabs carry their own datum inside a level. A mezzanine or raised wing is a
 * slab with a positive elevation, so finishes, furniture and ceilings must ride
 * on that datum instead of assuming every floor sits at the storey origin.
 */
export function slabDatum(slabs: Slab[] | undefined, point: Point): number {
  let datum = 0
  for (const slab of slabs || []) {
    if (slab.elevation <= datum + 0.001) continue
    if (!containsPoint(slab.polygon, point)) continue
    if (slab.openings.some((opening) => containsPoint(opening.polygon, point))) continue
    datum = slab.elevation
  }
  return datum
}

export function polygonCentre(polygon: Point[]): Point {
  return {
    x: polygon.reduce((sum, point) => sum + point.x, 0) / Math.max(1, polygon.length),
    z: polygon.reduce((sum, point) => sum + point.z, 0) / Math.max(1, polygon.length),
  }
}

export const roomDatum = (level: Level, polygon: Point[]) =>
  slabDatum(level.slabs, polygonCentre(polygon))

export const furnitureDatum = (level: Level, position: Point) => slabDatum(level.slabs, position)
