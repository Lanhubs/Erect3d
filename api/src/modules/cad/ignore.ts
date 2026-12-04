import type { CadEntity } from './dxf-geometry'
import { layerRole } from './layer-roles'
import { extentHeight, extentOf, extentWidth, polygonArea } from './measure'

const sheetWords = /title|north|legend|frame|border|sheet|logo|keynote|revision|block[-_]?tag/i

export type IgnoredEntry = { kind: string; count: number; evidence: string }

/** A block whose name says it belongs to the sheet rather than to the building. */
export function sheetBlock(entity: CadEntity): boolean {
  return Boolean(entity.blockName && sheetWords.test(entity.blockName))
}

/** Whether a solid carries an extrusion that lifts it out of the plan. */
export function threeDimensional(entity: CadEntity): boolean {
  const value = entity as unknown as { extrusionDirection?: { z?: number } }
  const z = value.extrusionDirection?.z
  return typeof z === 'number' && z !== 0 && z !== 1
}

const overlaps = (box: ReturnType<typeof extentOf>, core: ReturnType<typeof extentOf>) => {
  if (!box || !core) return false
  return !(box.maxX < core.minX || box.minX > core.maxX || box.maxY < core.minY || box.minY > core.maxY)
}

export type IgnoreResult = {
  kept: CadEntity[]
  ignored: IgnoredEntry[]
}

/**
 * Sheet furniture, annotation and anything drawn outside the plan are excluded from the model
 * but named in the record, so nothing disappears without a trace.
 */
export function ignoreSheetContent(
  entities: CadEntity[],
  core: { minX: number; minY: number; maxX: number; maxY: number } | null,
): IgnoreResult {
  const kept: CadEntity[] = [],
    counters = new Map<string, { count: number; evidence: string }>()
  const drop = (kind: string, evidence: string) => {
    const existing = counters.get(kind)
    if (existing) existing.count++
    else counters.set(kind, { count: 1, evidence })
  }
  for (const entity of entities) {
    const role = layerRole(entity.layer)
    if (sheetBlock(entity)) {
      drop('title block', `block ${entity.blockName} belongs to the sheet`)
      continue
    }
    if (role === 'title' || role === 'dimension') {
      drop(
        role === 'title' ? 'title block' : 'dimensions',
        `layer ${entity.layer || 'unnamed'} carries ${role} content`,
      )
      continue
    }
    if (role === 'annotation' && entity.text === undefined) {
      drop('annotation', `layer ${entity.layer || 'unnamed'} carries annotation geometry`)
      continue
    }
    if (core) {
      const box = extentOf(entity.points)
      if (box && !overlaps(box, core)) {
        drop('outside the plan', 'geometry lies outside the drawn plan')
        continue
      }
    }
    kept.push(entity)
  }
  return {
    kept,
    ignored: [...counters.entries()].map(([kind, entry]) => ({
      kind,
      count: entry.count,
      evidence: entry.evidence,
    })),
  }
}

/** A solid lifted out of the plan is projected back down, or reported when it cannot be. */
export function projectSolids(entities: CadEntity[], ignored: IgnoredEntry[]): CadEntity[] {
  const out: CadEntity[] = []
  let count = 0
  for (const entity of entities) {
    if (!threeDimensional(entity) && entity.type !== '3DFACE') {
      out.push(entity)
      continue
    }
    const box = extentOf(entity.points)
    if (!box || !(extentWidth(box) > 0) || !(extentHeight(box) > 0)) {
      count++
      continue
    }
    out.push({ ...entity, type: 'SOLID' })
  }
  if (count) ignored.push({ kind: '3D solid', count, evidence: 'a solid had no usable plan footprint' })
  return out
}

/**
 * The extent of the plan itself: the wall layer when the drawing names one, otherwise the
 * largest closed shape, otherwise everything that is drawn.
 */
export function planExtent(entities: CadEntity[]) {
  const drawn = entities.filter((entity) => entity.points.length > 1)
  const walls = drawn.filter((entity) => layerRole(entity.layer) === 'wall')
  if (walls.length) return extentOf(walls.flatMap((entity) => entity.points))
  const closed = drawn.filter((entity) => entity.closed)
  if (closed.length) {
    const largest = closed.reduce((best, entity) =>
      Math.abs(polygonArea(entity.points)) > Math.abs(polygonArea(best.points)) ? entity : best,
    )
    return extentOf(largest.points)
  }
  return extentOf(drawn.flatMap((entity) => entity.points))
}
