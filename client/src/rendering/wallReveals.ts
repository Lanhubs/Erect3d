import type { Point, Wall } from '../domain/types'
import { snapCoord, snapPoint, wallSubpath } from '../geometry/math'
import type { Solid } from '../geometry/walls'

export { baseGap, revealBand, revealDepth } from '../geometry/junctions'
import { baseGap, revealBand, revealDepth } from '../geometry/junctions'

/** The thinnest core a wall keeps so a reveal never hollows it out. */
const coreMinimum = 0.02

export type RevealPiece = {
  center: [number, number, number]
  size: [number, number, number]
  rotation: number
  /** The core is the recessed surface; the skins carry the wall's face. */
  kind: 'core' | 'skin'
}

type Span = { a: Point; b: Point; start: number; end: number }

/** The solid's spans along the wall, in the segments the renderer draws. */
const spans = (wall: Wall, solid: Solid): Span[] => {
  const points = wallSubpath(wall, solid.start, solid.end, 0.35)
  const step = (solid.end - solid.start) / Math.max(1, points.length - 1)
  return points.slice(0, -1).map((a, index) => ({
    a,
    b: points[index + 1],
    start: solid.start + index * step,
    end: solid.start + (index + 1) * step,
  }))
}

const along = (span: Span, offset: number): Point => {
  const ratio = (offset - span.start) / Math.max(1e-6, span.end - span.start)
  return snapPoint({
    x: span.a.x + (span.b.x - span.a.x) * ratio,
    z: span.a.z + (span.b.z - span.a.z) * ratio,
  })
}

const piece = (
  span: Span,
  from: number,
  to: number,
  bottom: number,
  top: number,
  thickness: number,
  offset: number,
  extend: number,
  kind: RevealPiece['kind'],
): RevealPiece | null => {
  const a = along(span, from),
    b = along(span, to)
  const dx = b.x - a.x,
    dz = b.z - a.z
  const length = Math.hypot(dx, dz)
  if (length <= 0.001 || top - bottom <= 0.001) return null
  const center: [number, number, number] = [
    snapCoord((a.x + b.x) / 2),
    snapCoord((bottom + top) / 2),
    snapCoord((a.z + b.z) / 2),
  ]
  if (offset !== 0) {
    center[0] += snapCoord((-dz / length) * offset)
    center[2] += snapCoord((dx / length) * offset)
  }
  return {
    center,
    size: [snapCoord(length + extend), snapCoord(top - bottom), snapCoord(thickness)],
    rotation: -Math.atan2(dz, dx),
    kind,
  }
}

/**
 * The boxes that draw one solid with its reveals.
 *
 * The core carries the wall's thickness and stays recessed; the two skins
 * carry the wall's face and stop short of every free edge, so the core shows
 * through as a jamb at an opening and a return at a wall end. The skins also
 * start above the floor, which leaves the shadow gap under the wall.
 */
export function revealPieces(wall: Wall, solid: Solid): RevealPiece[] {
  const depth = Math.min(revealDepth, Math.max(0, (wall.thickness - coreMinimum) / 2))
  if (depth < 0.005) return []
  const length = solid.end - solid.start
  if (length <= 0.001) return []
  const band = Math.min(revealBand, length / 3)
  const gap = solid.bottom <= 0.001 ? baseGap : 0
  const list = spans(wall, solid)
  const pieces: RevealPiece[] = []
  list.forEach((span, index) => {
    // Neighbouring spans overlap slightly so the curve keeps no seam.
    const extend = 0.0025 * (index > 0 ? 1 : 0) + 0.0025 * (index < list.length - 1 ? 1 : 0)
    const core = piece(
      span,
      span.start,
      span.end,
      solid.bottom,
      solid.top,
      wall.thickness - 2 * depth,
      0,
      extend,
      'core',
    )
    if (core) pieces.push(core)
    const skinStart = span.start + (index === 0 ? band : 0)
    const skinEnd = span.end - (index === list.length - 1 ? band : 0)
    if (skinEnd - skinStart <= 0.001) return
    const shift = (wall.thickness - depth) / 2
    for (const side of [-1, 1]) {
      const skin = piece(
        span,
        skinStart,
        skinEnd,
        solid.bottom + gap,
        solid.top,
        depth,
        side * shift,
        extend,
        'skin',
      )
      if (skin) pieces.push(skin)
    }
  })
  return pieces
}
