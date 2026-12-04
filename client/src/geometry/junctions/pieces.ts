import type { Wall } from '../../domain/types'
import type { Solid } from '../walls'
import { freeCap } from './caps'
import { solidSpans, spanPolygon, validPolygon } from './spans'
import type { EndConnection, PrismPiece, WallCap, WallJoin, WallSpan } from './types'

/** The depth of the recess at an opening edge, a wall end and the wall base. */
export const revealDepth = 0.05
/** The width of the recessed band that reads as a jamb or a return. */
export const revealBand = 0.06
/** The height of the shadow gap where the wall meets the floor. */
export const baseGap = 0.018
const coreMinimum = 0.02

function activeEndConnection(connection: EndConnection, bottom: number): EndConnection {
  if (connection.kind === 'corner') {
    const active = connection.neighbours.filter((item) => item.wall.height > bottom + 0.001)
    return active.length ? { kind: 'corner', neighbours: active } : { kind: 'free' }
  }
  if (connection.kind === 'butt') {
    return connection.wall.height > bottom + 0.001 ? connection : { kind: 'free' }
  }
  return connection
}

function bandJoin(join: WallJoin | undefined, bottom: number): WallJoin | undefined {
  if (!join) return undefined
  return {
    start: activeEndConnection(join.start, bottom),
    end: activeEndConnection(join.end, bottom),
    crosses: join.crosses.filter((item) => item.wall.height > bottom + 0.001),
  }
}

function heightBands(solid: Solid, join?: WallJoin): Solid[] {
  if (!join) return [solid]
  const heights: number[] = []
  const collect = (connection: EndConnection) => {
    if (connection.kind === 'corner') connection.neighbours.forEach((n) => heights.push(n.wall.height))
    else if (connection.kind === 'butt') heights.push(connection.wall.height)
  }
  collect(join.start)
  collect(join.end)
  join.crosses.forEach((item) => heights.push(item.wall.height))
  const cuts = [
    ...new Set([
      solid.bottom,
      ...heights.filter((h) => h > solid.bottom + 0.001 && h < solid.top - 0.001),
      solid.top,
    ]),
  ].sort((a, b) => a - b)
  return cuts.slice(0, -1).map((bottom, i) => ({
    start: solid.start,
    end: solid.end,
    bottom,
    top: cuts[i + 1],
  }))
}

const piece = (span: WallSpan, solid: Solid, kind: PrismPiece['kind']): PrismPiece | null => {
  const polygon = spanPolygon(span)
  return validPolygon(polygon) ? { polygon, bottom: solid.bottom, top: solid.top, kind } : null
}

function fullPieces(wall: Wall, solid: Solid, join: WallJoin | undefined, thickness = wall.thickness) {
  return solidSpans(wall, solid, join, thickness)
    .map((span) => piece(span, solid, thickness === wall.thickness ? 'full' : 'skirting'))
    .filter((item): item is PrismPiece => !!item)
}

function revealPieces(wall: Wall, solid: Solid, join: WallJoin | undefined, depth: number) {
  const full = solidSpans(wall, solid, join),
    core = solidSpans(wall, solid, join, wall.thickness - 2 * depth),
    pieces: PrismPiece[] = [],
    band = Math.min(revealBand, (solid.end - solid.start) / 3),
    gap = solid.bottom <= 0.001 ? baseGap : 0
  for (let index = 0; index < full.length; index++) {
    const outside = full[index],
      inside = core[index]
    if (!inside) continue
    const main = piece(inside, solid, 'core')
    if (main) pieces.push(main)
    const startTrim = outside.startCap.joined ? 0 : band,
      endTrim = outside.endCap.joined ? 0 : band
    if (outside.end - outside.start - startTrim - endTrim <= 0.001) continue
    const cap = (
      original: WallCap,
      inner: WallCap,
      offset: number,
      trim: number,
    ): { full: WallCap; core: WallCap } => ({
      full: trim ? freeCap(wall, offset) : original,
      core: trim ? freeCap(wall, offset, wall.thickness - 2 * depth) : inner,
    })
    const start = cap(outside.startCap, inside.startCap, outside.start + startTrim, startTrim),
      end = cap(outside.endCap, inside.endCap, outside.end - endTrim, endTrim),
      left = [start.full.left, end.full.left, end.core.left, start.core.left],
      right = [start.core.right, end.core.right, end.full.right, start.full.right]
    for (const polygon of [left, right])
      if (validPolygon(polygon))
        pieces.push({ polygon, bottom: solid.bottom + gap, top: solid.top, kind: 'skin' })
  }
  return pieces
}

/**
 * Opening-aware wall prisms with resolved ends. Curved walls keep their existing
 * tessellated boxes until they can use the same arc-offset treatment.
 */
export function wallPrismPieces(
  wall: Wall,
  solids: Solid[],
  join?: WallJoin,
  optimized = true,
): PrismPiece[] {
  if (wall.curve) return []
  const depth = Math.min(revealDepth, Math.max(0, (wall.thickness - coreMinimum) / 2)),
    pieces: PrismPiece[] = []
  for (const rawSolid of solids) {
    for (const solid of heightBands(rawSolid, join)) {
      const effectiveJoin = bandJoin(join, solid.bottom)
      if (optimized && depth >= 0.005) pieces.push(...revealPieces(wall, solid, effectiveJoin, depth))
      else {
        pieces.push(...fullPieces(wall, solid, effectiveJoin))
        if (solid.bottom === 0)
          pieces.push(
            ...fullPieces(
              wall,
              { ...solid, top: Math.min(0.09, solid.top) },
              effectiveJoin,
              wall.thickness + 0.018,
            ),
          )
      }
    }
  }
  return pieces
}
