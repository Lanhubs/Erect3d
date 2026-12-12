import sharp from 'sharp'
import type { Candidate } from '../contracts/analysis'

type Point = { x: number; y: number }
export type WallGap = {
  wallId: string
  start: number // fraction 0-1 along the wall from its first point
  end: number   // fraction 0-1 along the wall
  widthM: number
  kind: 'door' | 'window'
  centre: Point // normalized full-image coordinates
}

function makeInk(data: Uint8Array, width: number, height: number) {
  return (x: number, y: number) => {
    const px = Math.round(x),
      py = Math.round(y)
    if (px < 0 || py < 0 || px >= width || py >= height) return false
    const at = (py * width + px) * 4
    const gray =
      data[at] * 0.2126 + data[at + 1] * 0.7152 + data[at + 2] * 0.0722
    return gray < 190
  }
}

const nearInk = (ink: (x: number, y: number) => boolean, x: number, y: number) => {
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) if (ink(x + dx, y + dy)) return true
  return false
}

/**
 * Swing-arc score at a gap endpoint: a real door shows a quarter-circle arc
 * sweeping away from the wall on one side. Returns 0-1.
 */
function arcScore(
  ink: (x: number, y: number) => boolean,
  hinge: Point,
  wallUx: number,
  wallUy: number,
  wallNx: number,
  wallNy: number,
  radius: number,
  side: number,
) {
  let hits = 0,
    total = 0
  for (let deg = 15; deg <= 75; deg += 5) {
    const t = (deg * Math.PI) / 180,
      c = Math.cos(t),
      s = Math.sin(t)
    const x = hinge.x + radius * (c * wallUx + side * s * wallNx)
    const y = hinge.y + radius * (c * wallUy + side * s * wallNy)
    total++
    if (nearInk(ink, x, y)) hits++
  }
  return hits / Math.max(1, total)
}

/**
 * Scan every supplied wall segment for genuine openings in its ink band.
 *
 * A run of missing ink along the wall centreline counts as an opening only when
 * there is wall ink on both sides of it (this excludes wall endpoints and
 * corners, which naturally show no ink past their extremities). Each opening is
 * classified as a door (swing arc present at an endpoint) or a window (plain
 * frame gap).
 */
export async function scanWallGaps(
  bytes: Uint8Array,
  imageWidth: number,
  imageHeight: number,
  walls: Candidate[],
  metresPerPixel = 12 / 796,
): Promise<WallGap[]> {
  const { data } = await sharp(bytes, { limitInputPixels: 100_000_000 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const ink = makeInk(data, imageWidth, imageHeight)
  const gaps: WallGap[] = []

  const endExclude = 0.02 // ignore the extreme wall ends (mitres/corners show no ink past them)
  const sideProofPx = 20 // require wall ink this far on both sides of a candidate gap

  for (const wall of walls) {
    if (wall.kind !== 'wall' || wall.points.length !== 2) continue
    const [a, b] = wall.points
    const dx = b.x - a.x,
      dy = b.y - a.y
    const lenPx = Math.hypot(dx * imageWidth, dy * imageHeight)
    if (lenPx < 30) continue
    const ux = dx / Math.hypot(dx, dy),
      uy = dy / Math.hypot(dx, dy)
    const nx = -uy,
      ny = ux

    // Centreline ink coverage sampled along the wall.
    const steps = Math.round(lenPx)
    const cover: number[] = []
    for (let i = 0; i <= steps; i++) {
      const cx = a.x * imageWidth + ux * i,
        cy = a.y * imageHeight + uy * i
      let hits = 0
      for (let k = -2; k <= 2; k++)
        for (let j = -1; j <= 1; j++) if (ink(cx + nx * k + ux * j, cy + ny * k + uy * j)) hits++
      cover.push(hits / 15)
    }

    // The wall's actual inked extent: where the centreline is dark.
    let firstInk = -1,
      lastInk = -1
    for (let i = 0; i <= steps; i++) {
      if (cover[i] >= 0.6) {
        if (firstInk < 0) firstInk = i
        lastInk = i
      }
    }
    if (firstInk < 0 || lastInk - firstInk < 8) continue

    // Gap runs where the centreline is broken, strictly inside the inked extent.
    const runs: { start: number; end: number }[] = []
    let start = -1
    for (let i = Math.max(firstInk + 1, 0); i <= Math.min(lastInk - 1, steps); i++) {
      const gap = cover[i] < 0.3
      if (gap && start < 0) start = i
      if (!gap && start >= 0) {
        if (i - start >= 8) runs.push({ start, end: i - 1 })
        start = -1
      }
    }
    if (start >= 0 && Math.min(lastInk - 1, steps) - start >= 8)
      runs.push({ start, end: Math.min(lastInk - 1, steps) })

    for (const run of runs) {
      const s = run.start / steps,
        e = run.end / steps
      // Reject runs too close to the wall extremities.
      if (s < endExclude || e > 1 - endExclude) continue
      // Require wall ink on both sides within the inked extent.
      const leftLo = Math.max(firstInk, run.start - sideProofPx)
      const rightHi = Math.min(lastInk, run.end + sideProofPx)
      let inkLeft = false,
        inkRight = false
      for (let i = leftLo; i <= run.start; i++) if (cover[i] >= 0.4) inkLeft = true
      for (let i = run.end; i <= rightHi; i++) if (cover[i] >= 0.4) inkRight = true
      if (!inkLeft || !inkRight) continue

      const runLen = run.end - run.start + 1
      const widthM = ((runLen * metresPerPixel) || 0.01)

      // Classify by swing arc at either gap endpoint.
      let bestArc = 0
      for (const edge of [s, e]) {
        const hx = a.x * imageWidth + ux * (edge * steps),
          hy = a.y * imageHeight + uy * (edge * steps)
        for (const side of [1, -1]) {
          bestArc = Math.max(
            bestArc,
            arcScore(ink, { x: hx, y: hy }, ux, uy, nx, ny, runLen * 0.9, side),
          )
        }
      }
      const kind = bestArc > 0.5 ? 'door' : 'window'
      const cx = a.x + ux * (((s + e) / 2) * lenPx) / imageWidth
      const cy = a.y + uy * (((s + e) / 2) * lenPx) / imageHeight
      gaps.push({
        wallId: wall.id,
        start: s,
        end: e,
        widthM,
        kind,
        centre: { x: cx, y: cy },
      })
    }
  }
  return gaps
}
