import type { Building, Level, Point, Stair } from './types'
import { containsPoint, containsPolygon } from '../geometry/polygons'
import { fenceCrossesEnvelope } from '../geometry/siteEnvelope'
import { repairGeneratedFence } from '../geometry/site'
import { localToWorld, stairLanding, stairOpening, stairRise, stairSteps } from '../geometry/stairs'
import { stairPlacementValid } from '../geometry/stairPlacement'

export type CoordinationIssue = {
  kind: 'elevation' | 'wall-slab-clash' | 'stair' | 'headroom' | 'fence'
  levelId?: string
  targetId?: string
  message: string
}

const polyBounds = (poly: Point[]) => ({
  minX: Math.min(...poly.map((p) => p.x)),
  maxX: Math.max(...poly.map((p) => p.x)),
  minZ: Math.min(...poly.map((p) => p.z)),
  maxZ: Math.max(...poly.map((p) => p.z)),
})
function levelBoxesOverlap(a: Level, b: Level) {
  const ptsA = [...(a.slabs || []).flatMap((s) => s.polygon), ...a.rooms.flatMap((r) => r.polygon)],
    ptsB = [...(b.slabs || []).flatMap((s) => s.polygon), ...b.rooms.flatMap((r) => r.polygon)]
  if (!ptsA.length || !ptsB.length) return false
  const boxA = polyBounds(ptsA),
    boxB = polyBounds(ptsB)
  return (
    boxA.minX < boxB.maxX - 0.1 &&
    boxA.maxX > boxB.minX + 0.1 &&
    boxA.minZ < boxB.maxZ - 0.1 &&
    boxA.maxZ > boxB.minZ + 0.1
  )
}
export function stairHeadroom(stair: Stair, levels: Level[]) {
  const from = levels.find((l) => l.id === stair.fromLevelId),
    to = levels.find((l) => l.id === stair.toLevelId),
    steps = stairSteps(stair, levels)
  if (!from || !to || !steps.length) return { minClearance: 0 }
  const slabs = to.slabs || []
  let minClearance = Infinity
  const sample = (pt: Point, heightAboveFrom: number) => {
    for (const slab of slabs) {
      if (!containsPoint(slab.polygon, pt) || slab.openings.some((op) => containsPoint(op.polygon, pt)))
        continue
      const clearance =
        to.elevation + (slab.elevation || 0) - slab.thickness - (from.elevation + heightAboveFrom)
      if (clearance < minClearance) minClearance = clearance
    }
  }
  for (const step of steps) sample(localToWorld(stair, step.u, step.v), step.height)
  const landing = stairLanding(stair, levels)
  if (landing) sample(localToWorld(stair, landing.u, landing.v), landing.height)
  return { minClearance }
}

/** Keeps destination slab stair openings aligned with actual multi-storey stairs. */
export function syncStairOpeningsForBuilding(building: Building) {
  const levels = building.levels
  const validIds = new Set(
    levels.flatMap((level) => (level.stairs || []).map((stair) => stair.openingId)).filter(Boolean),
  )
  for (const level of levels) {
    if (level.locked) continue
    for (const slab of level.slabs || []) {
      slab.openings = slab.openings.filter((op) => op.kind !== 'stair' || validIds.has(op.id))
    }
  }
  for (const from of levels) {
    for (const stair of from.stairs || []) {
      const to = levels.find((level) => level.id === stair.toLevelId)
      if (!to || to.locked || !stair.openingId) continue
      const opening = stairOpening(stair, levels)
      if (opening.length < 3) continue
      const host =
        to.slabs?.find((slab) => slab.openings.some((op) => op.id === stair.openingId)) ||
        to.slabs?.find((slab) => containsPolygon(slab.polygon, opening))
      if (!host) continue
      for (const slab of to.slabs || []) {
        slab.openings = slab.openings.filter((op) => op.id !== stair.openingId)
      }
      host.openings.push({ id: stair.openingId, kind: 'stair', polygon: opening })
    }
  }
}

export function removeLevelFromBuilding(building: Building, id: string) {
  const levels = building.levels
  const removed = new Set(
    levels
      .flatMap((level) => level.stairs || [])
      .filter((stair) => stair.fromLevelId === id || stair.toLevelId === id)
      .map((stair) => stair.openingId),
  )
  building.levels = levels.filter((level) => level.id !== id)
  for (const level of building.levels) {
    level.stairs = level.stairs?.filter((stair) => stair.fromLevelId !== id && stair.toLevelId !== id)
    level.slabs?.forEach((slab) => {
      slab.openings = slab.openings.filter((opening) => !removed.has(opening.id))
    })
  }
  syncStairOpeningsForBuilding(building)
  repairGeneratedFence(building)
}

/** Updates a storey datum elevation, keeps optional upper floors stacked, and re-syncs stairs & site fence. */
export function alignLevelElevation(
  building: Building,
  levelId: string,
  nextElevation: number,
  shiftAbove = false,
) {
  const target = building.levels.find((level) => level.id === levelId)
  if (!target || !Number.isFinite(nextElevation) || target.locked) return false
  const delta = nextElevation - target.elevation
  const prevElevation = target.elevation
  target.elevation = nextElevation
  if (shiftAbove && Math.abs(delta) > 1e-6) {
    for (const level of building.levels) {
      if (level.id !== levelId && level.elevation > prevElevation && !level.locked) level.elevation += delta
    }
  }
  building.levels.sort((a, b) => a.elevation - b.elevation)
  syncStairOpeningsForBuilding(building)
  repairGeneratedFence(building)
  return true
}

/** Checks elevation coordination, slab-to-wall clashes, stair headroom & openings, and site fence bounds. */
export function validateBuildingCoordination(building: Building): CoordinationIssue[] {
  const issues: CoordinationIssue[] = []
  const add = (kind: CoordinationIssue['kind'], message: string, levelId?: string, targetId?: string) =>
    issues.push({ kind, levelId, targetId, message })
  const levels = [...building.levels].sort((a, b) => a.elevation - b.elevation)
  for (let i = 0; i < levels.length - 1; i++) {
    const lower = levels[i]
    for (let j = i + 1; j < levels.length; j++) {
      const upper = levels[j]
      if (!levelBoxesOverlap(lower, upper)) continue
      const gap = upper.elevation - lower.elevation
      const slab = upper.slabThickness || 0.2
      if (gap < slab + 1.8)
        add(
          'elevation',
          `${upper.name} overlaps or crowds ${lower.name} (clear spacing ${(gap - slab).toFixed(2)} m).`,
          upper.id,
        )
      else {
        const tall = lower.walls.find((w) => w.height > gap + 0.05)
        if (tall)
          add(
            'wall-slab-clash',
            `${lower.name} wall height (${tall.height.toFixed(2)} m) exceeds ${upper.name} floor datum.`,
            lower.id,
            tall.id,
          )
      }
      break
    }
  }
  for (const level of levels) {
    for (const stair of level.stairs || []) {
      const to = levels.find((item) => item.id === stair.toLevelId)
      if (!to || stairRise(stair, levels) <= 0.5) {
        add(
          'stair',
          `Stair on ${level.name} does not connect cleanly upward to a higher floor.`,
          level.id,
          stair.id,
        )
        continue
      }
      const { minClearance } = stairHeadroom(stair, levels)
      if (minClearance < 1.98)
        add(
          'headroom',
          `Stair from ${level.name} to ${to.name} has insufficient headroom (${minClearance.toFixed(2)} m < 2.00 m).`,
          level.id,
          stair.id,
        )
      else if (!stairPlacementValid(stair, levels, to.slabs || []))
        add(
          'stair',
          `Stair on ${level.name} intersects a wall or lacks a matching opening on ${to.name}.`,
          level.id,
          stair.id,
        )
    }
  }
  const fence = building.siteFence
  if (
    fence?.enabled !== false &&
    fence?.boundary?.length &&
    fenceCrossesEnvelope(building, fence.boundary, fence.thickness)
  )
    add('fence', 'Perimeter site fence intersects the building footprint.', undefined, fence.id)
  return issues
}
