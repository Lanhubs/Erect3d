import type { Candidate, Intelligence } from '../contracts/analysis'
import type { FurnitureType } from '../../../client/src/furniture/types'
import { containsPoint } from '../../../client/src/geometry/polygons'

type Pt = { x: number; z: number }
type Spec = { type: FurnitureType; w: number; d: number; dx: number; dz: number; orientation?: number }

const SKIP_RE =
  /\b(garage|porch|patio|deck|terrace|veranda|balcony|foyer|hall|hallway|corridor|entry|lobby|pantry|wic|closet|l\.?c\.?|stair)\b/i

function roomSpecs(label: string, category?: string): Spec[] {
  const text = `${category || ''} ${label}`.toLowerCase()
  if (SKIP_RE.test(text)) return []
  if (/\b(bed|bedroom|master|m\.?\s*bed|guest|suite)\b/.test(text) && !/\bbath\b/.test(text)) {
    return [
      { type: 'bed', w: 1.65, d: 2.0, dx: 0, dz: -0.2, orientation: 0 },
      { type: 'bedside-table', w: 0.48, d: 0.45, dx: -1.15, dz: -0.95, orientation: 0 },
      { type: 'wardrobe', w: 1.4, d: 0.58, dx: 0, dz: 1.45, orientation: 180 },
    ]
  }
  if (/\b(great|living|family|lounge|sitting)\b/.test(text)) {
    return [
      { type: 'sofa', w: 2.1, d: 0.9, dx: 0, dz: -0.75, orientation: 0 },
      { type: 'coffee-table', w: 1.1, d: 0.6, dx: 0, dz: 0.2, orientation: 0 },
      { type: 'television-unit', w: 1.5, d: 0.45, dx: 0, dz: 1.15, orientation: 180 },
    ]
  }
  if (/\bdining\b/.test(text)) {
    return [
      { type: 'dining-table', w: 1.65, d: 0.92, dx: 0, dz: 0, orientation: 0 },
      { type: 'dining-chair', w: 0.45, d: 0.45, dx: -0.45, dz: -0.78, orientation: 0 },
      { type: 'dining-chair', w: 0.45, d: 0.45, dx: 0.45, dz: 0.78, orientation: 180 },
    ]
  }
  if (/\b(office|study|den|library)\b/.test(text)) {
    return [
      { type: 'desk', w: 1.4, d: 0.7, dx: 0, dz: -0.35, orientation: 0 },
      { type: 'office-chair', w: 0.55, d: 0.55, dx: 0, dz: 0.35, orientation: 180 },
    ]
  }
  if (/\b(bath|wc|toilet|powder|restroom)\b/.test(text)) {
    return [
      { type: 'toilet', w: 0.45, d: 0.68, dx: -0.45, dz: 0, orientation: 0 },
      { type: 'bathroom-sink', w: 0.58, d: 0.46, dx: 0.45, dz: 0, orientation: 0 },
    ]
  }
  if (/\blaundry|utility\b/.test(text)) {
    return [{ type: 'washing-machine', w: 0.62, d: 0.62, dx: 0, dz: 0, orientation: 0 }]
  }
  return []
}

function overlaps(a: [number, number, number, number], b: [number, number, number, number]) {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
}

/**
 * Populates empty interior rooms with appropriately scaled furniture/fixtures from the catalog
 * when no furniture symbols were detected on the source plan.
 */
export function implyRoomFurniture(
  proposal: Intelligence,
  width: number,
  height: number,
  metresPerPixel: number,
): Intelligence {
  if (!metresPerPixel || metresPerPixel <= 0 || !width || !height) return proposal
  const px = (p: { x: number; y: number }): Pt => ({ x: p.x * width, z: p.y * height })
  const existing = proposal.candidates.filter((c) => c.kind === 'furniture' && c.points.length >= 2)
  const existingCentres = existing.map((f) => ({
    x: (f.points.reduce((s, p) => s + p.x, 0) / f.points.length) * width,
    z: (f.points.reduce((s, p) => s + p.y, 0) / f.points.length) * height,
  }))
  const doors = proposal.candidates
    .filter((c) => (c.kind === 'door' || c.kind === 'passage') && c.points.length === 2)
    .map((d) => ({
      x: ((d.points[0].x + d.points[1].x) / 2) * width,
      z: ((d.points[0].y + d.points[1].y) / 2) * height,
    }))

  const added: Candidate[] = []
  const marginPx = 0.25 / metresPerPixel
  const doorClearPx = 0.85 / metresPerPixel

  for (const room of proposal.candidates.filter((c) => c.kind === 'room' && c.points.length >= 3)) {
    const ring = room.points.map(px)
    if (existingCentres.some((pt) => containsPoint(ring, pt))) continue
    const specs = roomSpecs(room.label || '', room.roomCategory)
    if (!specs.length) continue

    const xs = ring.map((p) => p.x),
      zs = ring.map((p) => p.z),
      cx = (Math.min(...xs) + Math.max(...xs)) / 2,
      cz = (Math.min(...zs) + Math.max(...zs)) / 2
    const placedBoxes: [number, number, number, number][] = []

    for (const [idx, spec] of specs.entries()) {
      const hw = spec.w / metresPerPixel / 2,
        hd = spec.d / metresPerPixel / 2,
        pxCx = cx + spec.dx / metresPerPixel,
        pxCz = cz + spec.dz / metresPerPixel
      const box: [number, number, number, number] = [pxCx - hw, pxCz - hd, pxCx + hw, pxCz + hd]
      const corners: Pt[] = [
        { x: box[0] - marginPx, z: box[1] - marginPx },
        { x: box[2] + marginPx, z: box[1] - marginPx },
        { x: box[2] + marginPx, z: box[3] + marginPx },
        { x: box[0] - marginPx, z: box[3] + marginPx },
      ]
      if (!corners.every((pt) => containsPoint(ring, pt))) continue
      if (placedBoxes.some((other) => overlaps(box, other))) continue
      if (doors.some((d) => Math.hypot(d.x - pxCx, d.z - pxCz) < doorClearPx)) continue

      placedBoxes.push(box)
      added.push({
        id: `implied_furn_${room.id}_${idx}_${spec.type}`,
        kind: 'furniture',
        origin: 'inferred',
        furnitureType: spec.type,
        furnitureRotation: spec.orientation ?? 0,
        points: [
          { x: box[0] / width, y: box[1] / height },
          { x: box[2] / width, y: box[1] / height },
          { x: box[2] / width, y: box[3] / height },
          { x: box[0] / width, y: box[3] / height },
        ],
        confidence: 0.7,
        needsReview: true,
        evidence: `Implied ${spec.type} for ${room.label || room.id} based on room function and scale.`,
        uncertainties: ['Furniture item was implied because none was depicted in this room.'],
      })
    }
  }

  if (!added.length) return proposal
  return {
    ...proposal,
    candidates: [...proposal.candidates, ...added],
    warnings: [
      ...proposal.warnings,
      `Implied ${added.length} furniture item${added.length === 1 ? '' : 's'} in empty rooms; review or adjust placement.`,
    ].slice(0, 100),
  }
}
