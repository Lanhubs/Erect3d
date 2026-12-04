import type { ClassifiedWall, Segment } from './classification'
import { crossProduct, distance, midpoint, nearestOnSegment, parallelTo } from './measure'
import { bandRatio, type SegmentOptions } from './wall-bands'
import { gridOf } from './point-grid'
import type { CadPoint } from './types'

/** How much of the shorter stroke lies alongside the longer one. */
function overlapRatio(first: Segment, second: Segment): number {
  const length = Math.max(distance(first.from, first.to), distance(second.from, second.to))
  if (!(length > 0)) return 0
  const projections = [first, second].map((segment) => {
    const dx = segment.to.x - segment.from.x,
      dy = segment.to.y - segment.from.y,
      span = dx * dx + dy * dy
    if (!(span > 0)) return 0
    const t = ((second.from.x - segment.from.x) * dx + (second.from.y - segment.from.y) * dy) / span
    const u = ((second.to.x - segment.from.x) * dx + (second.to.y - segment.from.y) * dy) / span
    return Math.abs(u - t) * Math.sqrt(span)
  })
  return Math.min(1, Math.max(...projections) / length)
}

function centreOf(first: Segment, second: Segment, gap: number) {
  const dx = (first.to.x - first.from.x) / Math.max(1e-9, distance(first.from, first.to)),
    dy = (first.to.y - first.from.y) / Math.max(1e-9, distance(first.from, first.to))
  const side = crossProduct(first.from, first.to, second.from) >= 0 ? 1 : -1
  const shift = (side * gap) / 2
  return {
    from: { x: first.from.x - dy * shift, y: first.from.y + dx * shift },
    to: { x: first.to.x - dy * shift, y: first.to.y + dx * shift },
  }
}

/** Two strokes that run side by side are the two faces of one wall. */
export function pairedBands(segments: Segment[], options: SegmentOptions) {
  const pairs: { wall: ClassifiedWall; used: number[] }[] = []
  const taken = new Set<number>()
  const limit = bandRatio * options.extent
  for (let index = 0; index < segments.length; index++) {
    if (taken.has(index)) continue
    const first = segments[index]
    for (let other = index + 1; other < segments.length; other++) {
      if (taken.has(other)) continue
      const second = segments[other]
      if (!parallelTo(first.from, first.to, second.from, second.to, 0.08)) continue
      const gap = distance(first.from, second.from)
      if (gap <= 0 || gap > limit) continue
      if (overlapRatio(first, second) < 0.5) continue
      taken.add(index)
      taken.add(other)
      const { from, to } = centreOf(first, second, gap)
      pairs.push({
        wall: {
          id: '',
          case: 'C4',
          points: [from, to],
          thickness: gap,
          closed: false,
          evidence: `paired wall band, ${gap.toFixed(0)} units wide`,
          confidence: 0.8,
          curved: false,
          measured: true,
        },
        used: [index, other],
      })
      break
    }
  }
  return { pairs, taken }
}

/** How much of the drawing a band spans. */
const bandLength = (wall: ClassifiedWall) => distance(wall.points[0], wall.points[1])

type Band = {
  from: CadPoint
  to: CadPoint
  centre: CadPoint
  length: number
  thickness: number
}

const bandOf = (wall: ClassifiedWall): Band => ({
  from: wall.points[0],
  to: wall.points[1],
  centre: midpoint(wall.points[0], wall.points[1]),
  length: bandLength(wall),
  thickness: wall.thickness,
})

/**
 * A pair of thin lines that lies inside another band is a window drawn with two glazing lines,
 * not a second wall. The pair is held apart from the band that holds it.
 *
 * The bands are looked up by where they stand, and each band is offered the pairs that are still
 * looking for one. The first band that holds a pair is the one that holds it, which is what
 * looking at every pair against every band also found.
 */
export function nestedPairs(pairs: { wall: ClassifiedWall }[]) {
  const nested = new Map<number, number>()
  if (pairs.length < 2) return nested
  const bands = pairs.map((pair) => bandOf(pair.wall))
  const grid = gridOf(bands.map((band) => band.centre))
  for (let outer = 0; outer < bands.length; outer++) {
    const band = bands[outer]
    const radius = band.thickness / 2
    if (!(radius > 0)) continue
    const box = {
      minX: Math.min(band.from.x, band.to.x) - radius,
      minY: Math.min(band.from.y, band.to.y) - radius,
      maxX: Math.max(band.from.x, band.to.x) + radius,
      maxY: Math.max(band.from.y, band.to.y) + radius,
    }
    for (const cell of grid.covering(box)) {
      for (const index of [...cell]) {
        const inner = bands[index]
        if (inner.length >= band.length) continue
        if (inner.thickness > band.thickness) continue
        if (nearestOnSegment(inner.centre, band.from, band.to).distance >= radius) continue
        nested.set(index, outer)
        grid.remove(index)
      }
    }
  }
  return nested
}
