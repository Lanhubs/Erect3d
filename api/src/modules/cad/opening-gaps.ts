import type { ClassifiedOpening, ClassifiedWall } from './classification'
import type { OpeningContext } from './openings'
import { distance } from './measure'

/** The space between two walls that stop short of one another. */
function gapBetween(first: ClassifiedWall, second: ClassifiedWall) {
  const candidates: { at: { x: number; y: number }; width: number; axis: 'x' | 'y' }[] = []
  for (const a of [first.points[0], first.points[first.points.length - 1]])
    for (const b of [second.points[0], second.points[second.points.length - 1]]) {
      const horizontal =
        Math.abs(first.points[first.points.length - 1].x - first.points[0].x) >=
        Math.abs(first.points[first.points.length - 1].y - first.points[0].y)
      candidates.push({
        at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        width: distance(a, b),
        axis: horizontal ? 'x' : 'y',
      })
    }
  candidates.sort((one, other) => one.width - other.width)
  return candidates[0]
}

/** Two walls that stop short of each other leave a gap, and the gap is the opening. */
export function gapOpenings(walls: ClassifiedWall[], context: OpeningContext): ClassifiedOpening[] {
  const openings: ClassifiedOpening[] = []
  const minimum = context.extent * 0.03,
    maximum = context.extent * 0.15
  for (let index = 0; index < walls.length; index++) {
    for (let other = index + 1; other < walls.length; other++) {
      const first = walls[index],
        second = walls[other]
      if (first.measured || second.measured) continue
      const gap = gapBetween(first, second)
      if (!gap || gap.width < minimum || gap.width > maximum) continue
      openings.push({
        id: '',
        case: 'C10',
        kind: 'door',
        wallId: first.id,
        at: gap.at,
        width: gap.width,
        height: 2.1,
        sill: 0,
        axis: gap.axis,
        evidence: `wall gap ${gap.width.toFixed(0)} units`,
        confidence: 0.55,
      })
    }
  }
  return openings
}
