import type { CadEntity } from './dxf-geometry'
import type { CadPoint } from './types'
import type { ClassifiedOpening, ClassifiedWall, Segment } from './classification'
import { parallelToBand } from './wall-bands'
import {
  distance,
  extentHeight,
  extentOf,
  extentWidth,
  fittedCircle,
  midpoint,
  nearestOnSegment,
} from './measure'

/** The plan's longer extent; every rule is a share of it rather than a constant. */
export type OpeningContext = { extent: number; walls: ClassifiedWall[] }

const doorWords = /door|dr|d1|door_|-dr$|^dr/i
const windowWords = /window|win|w1|glaz|curtain|sliding/i

/** A block whose name says it is a door or a window. */
export function openingBlockKind(name: string | undefined): 'door' | 'window' | null {
  if (!name) return null
  const value = name.trim()
  if (!value) return null
  if (windowWords.test(value)) return 'window'
  if (doorWords.test(value)) return 'door'
  return null
}

/** The closest wall to a point, with how far away it is. */
export function closestWall(walls: ClassifiedWall[], point: CadPoint) {
  let best: { wall: ClassifiedWall; distance: number } | null = null
  for (const wall of walls) {
    for (let index = 1; index < wall.points.length; index++) {
      const near = nearestOnSegment(point, wall.points[index - 1], wall.points[index])
      if (!best || near.distance < best.distance) best = { wall, distance: near.distance }
    }
  }
  return best
}

const endpoints = (entity: CadEntity) => [entity.points[0], entity.points[entity.points.length - 1]]

/** The direction a wall runs along, which is the axis an opening in it follows. */
export const axisOf = (wall: ClassifiedWall) =>
  Math.abs(wall.points[wall.points.length - 1].x - wall.points[0].x) >=
  Math.abs(wall.points[wall.points.length - 1].y - wall.points[0].y)
    ? 'x'
    : 'y'

/**
 * A swing arc whose ends rest on a wall is the door that opens in it. The opening is the gap
 * between the ends; the leaf and the swing itself are not part of the building.
 */
export function swingOpenings(
  entities: CadEntity[],
  context: OpeningContext,
): { openings: ClassifiedOpening[]; unattached: CadEntity[] } {
  const openings: ClassifiedOpening[] = [],
    unattached: CadEntity[] = []
  const tolerance = context.extent * 0.02
  for (const entity of entities) {
    if (!entity.curved || entity.points.length < 3) continue
    const circle = fittedCircle(entity.points)
    if (!circle || circle.radius > context.extent * 0.25) continue
    const [start, end] = endpoints(entity)
    const host = closestWall(context.walls, start)
    const other = closestWall(context.walls, end)
    if (!host || !other || host.wall.id !== other.wall.id) {
      unattached.push(entity)
      continue
    }
    if (host.distance > tolerance || other.distance > tolerance) {
      unattached.push(entity)
      continue
    }
    const wall = host.wall
    const along = nearestOnSegment(start, wall.points[0], wall.points[wall.points.length - 1])
    const at = along.point
    const width = Math.max(distance(start, end), circle.radius)
    openings.push({
      id: '',
      case: 'C8',
      kind: 'door',
      wallId: wall.id,
      at,
      width,
      height: 2.1,
      sill: 0,
      axis: axisOf(wall),
      evidence: `door swing, radius ${circle.radius.toFixed(0)} units`,
      confidence: 0.75,
    })
  }
  return { openings, unattached }
}

/** A door or window placed as a block opens the nearest wall across from it. */
export function blockOpenings(entities: CadEntity[], context: OpeningContext): ClassifiedOpening[] {
  const openings: ClassifiedOpening[] = []
  for (const entity of entities) {
    const kind = openingBlockKind(entity.blockName)
    if (!kind || !entity.points.length) continue
    const centre = entity.points.reduce(
      (sum, point) => ({
        x: sum.x + point.x / entity.points.length,
        y: sum.y + point.y / entity.points.length,
      }),
      { x: 0, y: 0 },
    )
    const host = closestWall(context.walls, centre)
    if (!host || host.distance > context.extent * 0.1) continue
    const wall = host.wall
    const box = extentOf(entity.points)
    const width = box ? Math.max(extentWidth(box), extentHeight(box)) : 0
    openings.push({
      id: '',
      case: 'C9',
      kind,
      wallId: wall.id,
      at: nearestOnSegment(centre, wall.points[0], wall.points[wall.points.length - 1]).point,
      width,
      height: kind === 'door' ? 2.1 : 1.4,
      sill: kind === 'door' ? 0 : 0.9,
      axis: axisOf(wall),
      evidence: `${kind} block ${entity.blockName}`,
      confidence: 0.7,
    })
  }
  return openings
}

/** A window drawn in a band, with the sill height it is read at. */
const windowOpening = (host: ClassifiedWall, at: CadPoint, width: number): ClassifiedOpening => ({
  id: '',
  case: 'C11',
  kind: 'window',
  wallId: host.id,
  at,
  width,
  height: 1.4,
  sill: 0.9,
  axis: axisOf(host),
  evidence: `window band ${width.toFixed(0)} units wide`,
  confidence: 0.6,
})

/** A window the drawing states inside a band. */
export type BandWindow = { host: ClassifiedWall; at: CadPoint; width: number }

/**
 * The strokes that run inside a measured band are windows, not walls, so they are held apart
 * from the walls they belong to.
 */
export function bandWindows(segments: Segment[], walls: ClassifiedWall[], context: OpeningContext) {
  const windows: BandWindow[] = [],
    inside: Segment[] = []
  for (const wall of walls) {
    if (!wall.measured) continue
    const band = wall.points
    for (const segment of segments) {
      if (!parallelToBand(segment, band)) continue
      const near = nearestOnSegment(segment.from, band[0], band[band.length - 1])
      if (near.distance > wall.thickness) continue
      const length = distance(segment.from, segment.to)
      if (length < context.extent * 0.02) continue
      windows.push({ host: wall, at: near.point, width: length })
      inside.push(segment)
    }
  }
  return { windows, inside }
}

/** The windows a band states, once the walls they belong to carry their ids. */
export const windowOpenings = (windows: BandWindow[]): ClassifiedOpening[] =>
  windows.map((window) => windowOpening(window.host, window.at, window.width))

/**
 * A pair of thin lines inside a wall band is a window drawn with two glazing lines. The pair is
 * an opening in the band that holds it, never a wall of its own.
 */
export function nestedWindows(
  pairs: { wall: ClassifiedWall }[],
  nested: Map<number, number>,
): ClassifiedOpening[] {
  const openings: ClassifiedOpening[] = []
  for (const [inner, host] of nested) {
    // A band that holds another band is itself held by a wall, and only that wall carries an id.
    let wall = host
    while (nested.has(wall)) wall = nested.get(wall)!
    const glazing = pairs[inner].wall,
      band = pairs[wall].wall,
      centre = midpoint(glazing.points[0], glazing.points[1])
    const at = nearestOnSegment(centre, band.points[0], band.points[1]).point
    openings.push(windowOpening(band, at, distance(glazing.points[0], glazing.points[1])))
  }
  return openings
}
