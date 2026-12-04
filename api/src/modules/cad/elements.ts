import type { CadEntity } from './dxf-geometry'
import type { CadPoint } from './types'
import type { ClassifiedElement, Segment } from './classification'
import { layerRole } from './layer-roles'
import { distance, extentHeight, extentOf, extentWidth, parallelTo, polygonArea } from './measure'

const furnitureWords =
  /desk|table|chair|sofa|couch|bed|cabinet|wardrobe|shelf|counter|sink|toilet|bathtub|basin|stove|oven|fridge|washer|dryer|plant|tree|bench|workbench|shelf|car|sofa|armchair|tub|shower/i

const stairWords = /stair|step|flight|escalat|ladder|tread/i

/** Whether a block or layer names a piece of furniture rather than part of the structure. */
export function furnitureKind(entity: CadEntity): boolean {
  if (entity.blockName && furnitureWords.test(entity.blockName)) return true
  return layerRole(entity.layer) === 'furniture'
}

/** Whether a block names a stair. */
export function stairBlock(entity: CadEntity): boolean {
  return Boolean(entity.blockName && stairWords.test(entity.blockName))
}

/** A small closed shape is a column rather than a room. */
export function columnShapes(shapes: CadEntity[], extent: number, planArea: number) {
  const columns: { element: ClassifiedElement; entity: CadEntity }[] = []
  for (const shape of shapes) {
    const box = extentOf(shape.points)
    if (!box) continue
    const major = Math.max(extentWidth(box), extentHeight(box))
    if (major > extent * 0.25) continue
    const area = Math.abs(polygonArea(shape.points))
    if (planArea > 0 && area > planArea * 0.02) continue
    columns.push({
      entity: shape,
      element: {
        id: '',
        case: 'C17',
        kind: 'column',
        points: shape.points,
        evidence: `column footprint ${major.toFixed(0)} units across`,
        confidence: layerRole(shape.layer) === 'column' ? 0.85 : 0.6,
      },
    })
  }
  return columns
}

/** Furniture is never a wall, so it is kept as its own kind with its own evidence. */
export function furniture(entities: CadEntity[]): ClassifiedElement[] {
  const items: ClassifiedElement[] = []
  for (const entity of entities) {
    if (!furnitureKind(entity) || !entity.points.length) continue
    items.push({
      id: '',
      case: 'C16',
      kind: 'furniture',
      points: entity.points,
      evidence: entity.blockName ? `furniture block ${entity.blockName}` : 'furniture layer',
      confidence: entity.blockName ? 0.8 : 0.55,
    })
  }
  return items
}

/** How far a tread sits from the first one, measured across the run of treads. */
function offsetOf(group: Segment[], segment: Segment) {
  const first = group[0],
    dx = first.to.x - first.from.x,
    dy = first.to.y - first.from.y,
    span = Math.hypot(dx, dy)
  if (!(span > 0)) return 0
  const ox = segment.from.x - first.from.x,
    oy = segment.from.y - first.from.y
  return (ox * -dy + oy * dx) / span
}

/**
 * The treads of a stair step evenly and are about the same length. A run of parallel lines that
 * does not do both is hatching or a set of dimensions rather than a flight of steps.
 */
function stairRun(group: Segment[]) {
  const offsets = group.map((segment) => offsetOf(group, segment)).sort((a, b) => a - b)
  const gaps: number[] = []
  for (let index = 1; index < offsets.length; index++) gaps.push(offsets[index] - offsets[index - 1])
  const smallest = Math.min(...gaps)
  if (!(smallest > 0) || Math.max(...gaps) > smallest * 1.5) return false
  const length = distance(group[0].from, group[0].to)
  return group.every((segment) => {
    const size = distance(segment.from, segment.to)
    return size >= length * 0.6 && size <= length * 1.6
  })
}

/** A run of evenly spaced parallel treads is a stair. */
export function stairs(segments: Segment[], extent: number): ClassifiedElement[] {
  const treads: Segment[][] = []
  const used = new Set<number>()
  for (let index = 0; index < segments.length; index++) {
    if (used.has(index)) continue
    const first = segments[index]
    const group: Segment[] = [first]
    for (let other = index + 1; other < segments.length; other++) {
      if (used.has(other)) continue
      const second = segments[other]
      if (!parallelTo(first.from, first.to, second.from, second.to, 0.08)) continue
      // The run is a cluster of the plan, so it may not spread across the whole drawing.
      if (distance(first.from, second.from) > extent * 0.25) continue
      group.push(second)
      used.add(other)
    }
    if (group.length >= 6 && stairRun(group)) {
      group.forEach((segment) => used.add(segments.indexOf(segment)))
      treads.push(group)
    }
  }
  return treads.map((group) => {
    const points: CadPoint[] = []
    for (const tread of group) {
      points.push(tread.from, tread.to)
    }
    return {
      id: '',
      case: 'C18',
      kind: 'stair' as const,
      points,
      evidence: `stair treads x${group.length}`,
      confidence: 0.75,
    }
  })
}

/** A block that names a stair is a stair whatever shape it draws. */
export function stairBlocks(entities: CadEntity[]): ClassifiedElement[] {
  return entities
    .filter((entity) => stairBlock(entity) && entity.points.length)
    .map((entity) => ({
      id: '',
      case: 'C18' as const,
      kind: 'stair' as const,
      points: entity.points,
      evidence: `stair block ${entity.blockName}`,
      confidence: 0.8,
    }))
}
