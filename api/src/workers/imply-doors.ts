import type { Candidate, Intelligence } from '../contracts/analysis'
import { containsPoint } from '../../../client/src/geometry/polygons'

type Pt = { x: number; z: number }

const OUTDOOR_RE = /\b(porch|patio|deck|terrace|veranda|balcony|court|courtyard|atrium)\b/i
const PUBLIC_RE = /\b(foyer|hall|hallway|corridor|entry|lobby|great|living|family|dining|kitchen)\b/i
const COMPACT_RE = /\b(bath|wc|toilet|powder|pantry|closet|wic|l\.?c\.?|laundry|utility|store)\b/i

function edgeDist(p: Pt, ring: Pt[]) {
  let min = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      dx = b.x - a.x,
      dz = b.z - a.z,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    min = Math.min(min, Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz))
  }
  return min
}

function roomPriority(room: Candidate) {
  const label = `${room.roomCategory || ''} ${room.label || ''}`
  if (PUBLIC_RE.test(label)) return 3
  if (COMPACT_RE.test(label)) return 1
  return 2
}

/**
 * Adds implied interior doors on shared partition walls for enclosed rooms that have no detected
 * entrance, keeping every room reachable in 2D and walkable in 3D.
 */
export function implyMissingDoors(
  proposal: Intelligence,
  width: number,
  height: number,
  metresPerPixel: number,
): Intelligence {
  if (!metresPerPixel || metresPerPixel <= 0 || !width || !height) return proposal
  const px = (p: { x: number; y: number }): Pt => ({ x: p.x * width, z: p.y * height })
  const tolPx = Math.max(6, 0.45 / metresPerPixel)

  const rooms = proposal.candidates
    .filter(
      (c) =>
        c.kind === 'room' &&
        c.points.length >= 3 &&
        !['porch', 'veranda', 'balcony', 'patio', 'deck'].includes(c.roomCategory || '') &&
        !OUTDOOR_RE.test(c.label || ''),
    )
    .map((c) => ({ candidate: c, ring: c.points.map(px) }))

  if (rooms.length < 2) return proposal

  const walls = proposal.candidates.filter((c) => c.kind === 'wall' && !c.curve && c.points.length >= 2)
  const openings = proposal.candidates.filter(
    (c) => (c.kind === 'door' || c.kind === 'passage') && c.points.length === 2,
  )

  const added: Candidate[] = []
  const allOpenings = () => [...openings, ...added]

  const hasAccess = (ring: Pt[]) =>
    allOpenings().some((op) => {
      const a = px(op.points[0]),
        b = px(op.points[1]),
        mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      return edgeDist(mid, ring) <= tolPx
    })

  for (const room of rooms) {
    if (hasAccess(room.ring)) continue
    const label = `${room.candidate.roomCategory || ''} ${room.candidate.label || ''}`
    const doorMetres = COMPACT_RE.test(label) ? 0.76 : 0.86
    const doorPx = doorMetres / metresPerPixel
    const probePx = Math.max(8, 0.35 / metresPerPixel)

    let best: { score: number; wall: Candidate; a: Pt; b: Pt } | undefined

    for (const wall of walls) {
      for (let i = 1; i < wall.points.length; i++) {
        const a = px(wall.points[i - 1]),
          b = px(wall.points[i]),
          dx = b.x - a.x,
          dz = b.z - a.z,
          len = Math.hypot(dx, dz)
        if (len < doorPx + 4) continue
        const ux = dx / len,
          uz = dz / len,
          nx = -uz,
          nz = ux

        // Sample candidate centres along the wall segment to find one shared with another room.
        const steps = Math.max(1, Math.min(7, Math.floor(len / Math.max(12, doorPx * 0.6))))
        for (let s = 1; s <= steps; s++) {
          const t = s / (steps + 1),
            cx = a.x + dx * t,
            cz = a.z + dz * t
          if (t * len < doorPx / 2 + 2 || (1 - t) * len < doorPx / 2 + 2) continue
          if (edgeDist({ x: cx, z: cz }, room.ring) > tolPx) continue

          const side1 = { x: cx + nx * probePx, z: cz + nz * probePx },
            side2 = { x: cx - nx * probePx, z: cz - nz * probePx }
          const inSelf1 = containsPoint(room.ring, side1),
            inSelf2 = containsPoint(room.ring, side2)
          if (inSelf1 === inSelf2) continue
          const otherPt = inSelf1 ? side2 : side1
          const other = rooms.find((r) => r !== room && containsPoint(r.ring, otherPt))
          if (!other) continue

          const score = roomPriority(other.candidate) * 10 + Math.min(len / doorPx, 5)
          if (!best || score > best.score) {
            best = {
              score,
              wall,
              a: { x: cx - (ux * doorPx) / 2, z: cz - (uz * doorPx) / 2 },
              b: { x: cx + (ux * doorPx) / 2, z: cz + (uz * doorPx) / 2 },
            }
          }
        }
      }
    }

    if (!best) continue
    added.push({
      id: `implied_door_${room.candidate.id}`,
      kind: 'door',
      origin: 'inferred',
      wallId: best.wall.id,
      points: [
        { x: best.a.x / width, y: best.a.z / height },
        { x: best.b.x / width, y: best.b.z / height },
      ],
      doorStyle: 'flush',
      swing: 'in',
      hinge: 'left',
      confidence: 0.72,
      needsReview: true,
      evidence: `Implied interior entrance on shared partition wall ${best.wall.id} for ${room.candidate.label || room.candidate.id}.`,
      uncertainties: ['Door position and swing are implied because no entrance symbol was detected.'],
    })
  }

  if (!added.length) return proposal
  return {
    ...proposal,
    candidates: [...proposal.candidates, ...added],
    warnings: [
      ...proposal.warnings,
      `Implied ${added.length} interior door${added.length === 1 ? '' : 's'} for enclosed rooms without detected entrances; review swing and placement.`,
    ].slice(0, 100),
  }
}
