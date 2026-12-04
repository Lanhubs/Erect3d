import type { CadEntity } from './dxf-geometry'
import type { CadPoint } from './types'
import type { ClassifiedWall, Segment } from './classification'
import { layerRole } from './layer-roles'
import {
  crossProduct,
  distance,
  extentHeight,
  extentOf,
  extentWidth,
  midpoint,
  polylineLength,
} from './measure'

/** A wall band is thin against the plan: at most this share of the plan's long side. */
export const bandRatio = 0.025
/** A single-line wall runs at least this share of the plan's long side. */
export const longStrokeRatio = 0.12

export type SegmentOptions = {
  /** The plan's longer extent, so every rule is a share of the drawing rather than a constant. */
  extent: number
}

/** Splits an open polyline into its straight pieces, keeping the source entity. */
export function segmentsOf(entity: CadEntity): Segment[] {
  if (entity.closed || entity.points.length < 2) return []
  const out: Segment[] = []
  for (let index = 1; index < entity.points.length; index++)
    out.push({ from: entity.points[index - 1], to: entity.points[index], entity })
  return out
}

/** Merges the pieces of a polyline that run in the same direction without a turn. */
export function mergeCollinear(segments: Segment[]): Segment[] {
  const out: Segment[] = []
  for (const segment of segments) {
    const previous = out[out.length - 1]
    if (previous && previous.entity === segment.entity) {
      const before = previous.from,
        after = segment.to
      const first = { x: segment.from.x - before.x, y: segment.from.y - before.y },
        second = { x: after.x - segment.from.x, y: after.y - segment.from.y }
      const aligned =
        Math.abs(first.x * second.y - first.y * second.x) <
        Math.max(1e-9, Math.hypot(first.x, first.y) * Math.hypot(second.x, second.y) * 0.02)
      if (aligned) {
        previous.to = after
        continue
      }
    }
    out.push({ ...segment })
  }
  return out
}

/** Two edges lie along the same line when their directions differ by less than a half turn. */
function sameLine(a: CadPoint, b: CadPoint, c: CadPoint, d: CadPoint, tolerance = 0.08): boolean {
  const first = Math.atan2(b.y - a.y, b.x - a.x),
    second = Math.atan2(d.y - c.y, d.x - c.x)
  let difference = Math.abs(first - second) % Math.PI
  if (difference > Math.PI / 2) difference = Math.PI - difference
  return difference <= tolerance
}

/** The perpendicular distance between two edges that run along the same line. */
function lineDistance(
  first: { from: CadPoint; to: CadPoint },
  second: { from: CadPoint; to: CadPoint },
): number {
  const span = distance(first.from, first.to)
  if (!(span > 0)) return 0
  return Math.abs(crossProduct(first.from, first.to, second.from)) / span
}

/** The two longest parallel edges of a closed shape, which bound a wall band. */
function bandFaces(points: CadPoint[]) {
  const edges: { from: CadPoint; to: CadPoint; length: number }[] = []
  for (let index = 0; index < points.length; index++) {
    const from = points[index],
      to = points[(index + 1) % points.length]
    edges.push({ from, to, length: distance(from, to) })
  }
  const sorted = [...edges].sort((a, b) => b.length - a.length)
  const first = sorted[0]
  if (!first) return null
  const partner = sorted.find(
    (edge) =>
      edge !== first &&
      sameLine(edge.from, edge.to, first.from, first.to) &&
      edge.length > first.length * 0.5,
  )
  if (!partner) return null
  const gap = lineDistance(first, partner)
  return { first, partner, gap }
}

/** A filled or closed band that is thin against the plan: a poché wall or a wall footprint. */
export function filledBands(entities: CadEntity[], options: SegmentOptions) {
  const bands: { wall: ClassifiedWall; entity: CadEntity }[] = []
  for (const entity of entities) {
    if (!entity.closed || entity.points.length < 4) continue
    const extent = extentOf(entity.points)
    if (!extent) continue
    const minor = Math.min(extentWidth(extent), extentHeight(extent)),
      major = Math.max(extentWidth(extent), extentHeight(extent))
    if (minor > bandRatio * options.extent || major < longStrokeRatio * options.extent) continue
    const faces = bandFaces(entity.points)
    if (!faces || !(faces.gap > 0)) continue
    const { first, partner, gap } = faces
    const side = crossProduct(first.from, first.to, midpoint(partner.from, partner.to)) >= 0 ? 1 : -1
    const dx = (first.to.x - first.from.x) / Math.max(1e-9, first.length),
      dy = (first.to.y - first.from.y) / Math.max(1e-9, first.length)
    const shift = (side * gap) / 2
    const centre: CadPoint[] = [
      { x: first.from.x - dy * shift, y: first.from.y + dx * shift },
      { x: first.to.x - dy * shift, y: first.to.y + dx * shift },
    ]
    const isPoché = entity.type === 'SOLID'
    bands.push({
      entity,
      wall: {
        id: '',
        case: isPoché ? 'C6' : 'C7',
        points: centre,
        thickness: gap,
        closed: false,
        evidence: isPoché
          ? `filled wall band, ${gap.toFixed(0)} units wide`
          : `closed wall footprint, ${gap.toFixed(0)} units wide`,
        confidence: isPoché ? 0.85 : 0.7,
        curved: false,
        measured: true,
      },
    })
  }
  return bands
}

/** A lone long stroke is a wall drawn as a centreline, so its width has to be assumed. */
export function singleWalls(segments: Segment[], options: SegmentOptions): ClassifiedWall[] {
  const walls: ClassifiedWall[] = []
  for (const segment of segments) {
    const length = distance(segment.from, segment.to)
    if (length < longStrokeRatio * options.extent) continue
    const onWallLayer = layerRole(segment.entity.layer) === 'wall'
    walls.push({
      id: '',
      case: 'C5',
      points: [segment.from, segment.to],
      thickness: 0,
      closed: false,
      evidence: onWallLayer
        ? 'single stroke wall, thickness inferred'
        : 'single stroke wall on an unlabelled layer, thickness inferred',
      confidence: onWallLayer ? 0.6 : 0.4,
      curved: false,
      measured: false,
    })
  }
  return walls
}

/** The length of a polyline, used when a wall is drawn as one continuous curve. */
export const strokeLength = (entity: CadEntity) => polylineLength(entity.points)

/** Whether a stroke runs along the band it sits in. */
export function parallelToBand(segment: Segment, band: CadPoint[]): boolean {
  const dx = band[band.length - 1].x - band[0].x,
    dy = band[band.length - 1].y - band[0].y
  const span = Math.hypot(dx, dy)
  if (!(span > 0)) return false
  const first = Math.atan2(dy, dx),
    second = Math.atan2(segment.to.y - segment.from.y, segment.to.x - segment.from.x)
  let difference = Math.abs(first - second)
  if (difference > Math.PI) difference = Math.abs(difference - Math.PI * 2)
  return difference <= 0.1
}
