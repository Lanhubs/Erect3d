import type { Level, Selection } from '../domain/types'
import { wallSubpath } from '../geometry/math'
import type { Vertex } from '../geometry/roof'
import { wallSolids } from '../geometry/walls'
import { resolveWallJunctions, solidSpans } from '../geometry/junctions'
import type { SoftwareFace as Face } from './softwareDetails'

/** Wall faces for the software preview, sharing the WebGL junction footprints. */
export function softwareWalls(
  level: Level,
  selection: Selection,
  sectionHeight: number | null,
  measure: (points: Vertex[]) => number,
): Face[] {
  const faces: Face[] = [],
    joins = resolveWallJunctions(level.walls)
  for (const wall of level.walls) {
    for (const [i, solid] of wallSolids(wall, level.doors, level.windows, level.passages || []).entries()) {
      const high = sectionHeight === null ? solid.top : Math.min(solid.top, sectionHeight)
      if (high <= solid.bottom) continue
      const selected = selection?.kind === 'wall' && selection.id === wall.id
      const spans = wall.curve
        ? wallSubpath(wall, solid.start, solid.end, 0.35)
            .map((a, segment, path) => {
              const b = path[segment + 1],
                dx = b.x - a.x,
                dz = b.z - a.z,
                length = Math.hypot(dx, dz) || 1,
                ox = ((-dz / length) * wall.thickness) / 2,
                oz = ((dx / length) * wall.thickness) / 2
              return {
                startCap: {
                  left: { x: a.x + ox, z: a.z + oz },
                  right: { x: a.x - ox, z: a.z - oz },
                },
                endCap: {
                  left: { x: b.x + ox, z: b.z + oz },
                  right: { x: b.x - ox, z: b.z - oz },
                },
              }
            })
            .slice(0, -1)
        : solidSpans(wall, solid, joins.get(wall.id))
      spans.forEach((span, segment) => {
        const a = span.startCap.left,
          b = span.endCap.left,
          c = span.endCap.right,
          d = span.startCap.right,
          base: Vertex[] = [
            [a.x, solid.bottom, a.z],
            [b.x, solid.bottom, b.z],
            [b.x, high, b.z],
            [a.x, high, a.z],
          ],
          cap: Vertex[] = [
            [a.x, high, a.z],
            [b.x, high, b.z],
            [c.x, high, c.z],
            [d.x, high, d.z],
          ]
        faces.push({
          key: `${wall.id}-${i}-${segment}`,
          vertices: base,
          fill: selected ? '#c1a875' : wall.color || '#dedbd1',
          stroke: '#8d8f88',
          depth: measure(base),
          select: { kind: 'wall', id: wall.id },
        })
        faces.push({
          key: `${wall.id}-${i}-${segment}-cap`,
          vertices: cap,
          fill: selected ? '#ddc798' : '#f1efe8',
          stroke: '#aaa99f',
          depth: measure(cap) + 0.001,
          select: { kind: 'wall', id: wall.id },
        })
      })
    }
  }
  return faces
}
