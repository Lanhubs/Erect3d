import type { Intelligence, Candidate } from '../contracts/analysis'
import { bridgeOpeningHosts } from './opening-bridges'
import { completeGarageOpenings } from './garage-openings'
import { scanWallGaps, type WallGap } from './source-wall-gaps'
type Point = { x: number; y: number }

const OPENING_KINDS = ['door', 'window', 'passage']

/**
 * Source-driven opening normalization.
 *
 * The provider frequently returns door swing leaves perpendicular to (or offset from) the
 * host wall, or invents openings where the source only shows a window. This pass
 * keeps openings whose endpoints are anchored to a real host wall, snaps them to
 * the nearest source gap, and demotes floating swing leaves (no endpoint on the
 * wall) to reviewable evidence instead of erecting them without a host.
 */
export async function normalizeSourceOpenings(
  proposal: Intelligence,
  bytes: Uint8Array,
  width: number,
  height: number,
  metresPerPixel: number,
): Promise<Intelligence> {
  const result = structuredClone(proposal)
  const walls = result.candidates.filter(
    (item) => item.kind === 'wall' && !item.curve && item.points.length === 2,
  )
  const gaps = await scanWallGaps(bytes, width, height, walls, metresPerPixel)
  const gapsByWall = new Map<string, WallGap[]>()
  for (const gap of gaps) {
    const list = gapsByWall.get(gap.wallId) || []
    list.push(gap)
    gapsByWall.set(gap.wallId, list)
  }

  const openingCandidates = result.candidates.filter((c) => OPENING_KINDS.includes(c.kind))
  const kept: Candidate[] = []
  const warnings: string[] = [...(result.warnings || [])]

  // ---- Existing openings: anchor to source gaps or demote unsupported leaves ----
  //
  // The provider often returns door swing leaves perpendicular to (or offset from) the host
  // wall, or invents openings where the source only shows a window. A real opening
  // has at least one endpoint ON the host wall along the gap. Floating leaves (no
  // endpoint on the wall) are demoted to reviewable evidence instead of erected.
  for (const opening of openingCandidates) {
    const host = walls.find((w) => w.id === opening.wallId)
    if (!host || opening.points.length !== 2) {
      kept.push(opening)
      continue
    }
    const points = opening.points.map((p) => ({ x: p.x * width, y: p.y * height }))
    const [a, b] = host.points.map((p) => ({ x: p.x * width, y: p.y * height }))
    const dx = b.x - a.x,
      dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (!len) {
      kept.push(opening)
      continue
    }
    const ux = dx / len,
      uy = dy / len
    const thicknessPx = Math.max(3, ((host.thickness || 0.006) * width) / 2 + 2)
    const onWall = (p: { x: number; y: number }) => {
      const offset = (p.x - a.x) * ux + (p.y - a.y) * uy
      const dist = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len
      return offset >= -thicknessPx && offset <= len + thicknessPx && dist <= thicknessPx
    }
    const pointsOnWall = points.filter(onWall).length

    // Find the nearest source gap on this host wall to the opening centre.
    const centre = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
    const centreOffset =
      (centre.x - a.x) * ux + (centre.y - a.y) * uy
    const centreFraction = centreOffset / len
    const hostGaps = gapsByWall.get(host.id) || []
    const nearest = hostGaps
      .map((g) => ({ gap: g, centre: (g.start + g.end) / 2, dist: Math.abs(centreFraction - (g.start + g.end) / 2) }))
      .sort((x, y) => x.dist - y.dist)[0]

    if (pointsOnWall === 0) {
      // Floating leaf / swing arc with no endpoint on the host wall: a real opening
      // is anchored to the wall. Retain as reviewable evidence, do not erect.
      warnings.push(
        `Opening ${opening.id} (${opening.kind}) on wall ${host.id} is a floating leaf with no endpoint on the wall; retained as unknown evidence, not erected.`,
      )
      kept.push({
        ...opening,
        kind: 'unknown',
        wallId: undefined,
        confidence: Math.min((opening.confidence || 0.5) * 0.5, 0.35),
        needsReview: true,
        uncertainties: [
          ...(opening.uncertainties || []),
          'No source opening mark anchors this leaf to the host wall; it was not erected into the model.',
        ].slice(0, 20),
      })
      continue
    }

    // Anchored opening: snap to the nearest source gap when one is close enough.
    if (nearest && nearest.dist <= 0.12) {
      const { gap } = nearest
      const p0 = { x: host.points[0].x * width, y: host.points[0].y * height }
      const p1 = { x: host.points[1].x * width, y: host.points[1].y * height }
      const dxx = p1.x - p0.x,
        dyy = p1.y - p0.y
      const l = Math.hypot(dxx, dyy)
      const uxx = dxx / l,
        uyy = dyy / l
      const snap = (fraction: number) => ({
        x: (p0.x + uxx * fraction * l) / width,
        y: (p0.y + uyy * fraction * l) / height,
      })
      kept.push({
        ...opening,
        wallId: host.id,
        points: [snap(gap.start), snap(gap.end)],
        confidence: Math.min(opening.confidence || 0.5, 0.9),
        uncertainties: [
          ...(opening.uncertainties || []),
          `Opening snapped to source ${gap.kind} gap on wall ${host.id} (${(gap.widthM || 0).toFixed(2)}m).`,
        ].slice(0, 20),
      })
      continue
    }

    // Anchored but no nearby source gap: keep the provider's geometry on the wall for
    // review, unless it is a low-confidence / inferred insertion (e.g. a repair
    // pass invented a door the source does not show).
    const hasSourceGap = Boolean(nearest && nearest.dist <= 0.12)
    if (!hasSourceGap && ((opening.confidence || 0) < 0.75 || opening.origin === 'inferred')) {
      warnings.push(
        `Opening ${opening.id} (${opening.kind}) on wall ${host.id} has no supporting source gap and is a low-confidence insertion; retained as unknown evidence, not erected.`,
      )
      kept.push({
        ...opening,
        kind: 'unknown',
        wallId: undefined,
        confidence: Math.min((opening.confidence || 0.5) * 0.5, 0.35),
        needsReview: true,
        uncertainties: [
          ...(opening.uncertainties || []),
          'No source opening mark supports this insertion; it was not erected into the model.',
        ].slice(0, 20),
      })
      continue
    }
    if (!hasSourceGap) {
      kept.push({
        ...opening,
        wallId: host.id,
        uncertainties: [
          ...(opening.uncertainties || []),
          'No source opening mark was found at this exact location; geometry is retained from the reading for review.',
        ].slice(0, 20),
      })
      continue
    }
  }

  return {
    ...result,
    candidates: [
      ...result.candidates.filter((c) => !OPENING_KINDS.includes(c.kind)),
      ...kept,
    ],
    warnings,
  }
}

export function alignOpeningHosts(proposal: Intelligence, width: number, height: number) {
  const result = bridgeOpeningHosts(completeGarageOpenings(proposal, width, height), width, height)
  const scale = result.understanding?.scale
  const reference = scale ? Math.hypot((scale.b.x - scale.a.x) * width, (scale.b.y - scale.a.y) * height) : 0
  const metresPerPixel = scale && reference > 0 ? scale.knownMetres / reference : 0
  const walls = result.candidates.filter(
    (item) =>
      item.kind === 'wall' &&
      !item.curve &&
      !(/^cv_/.test(item.id) && (item.thickness || 0) * width * metresPerPixel > 1.5),
  )
  const pixel = (p: Point) => ({ x: p.x * width, y: p.y * height })
  for (const opening of result.candidates.filter(
    (item) => ['door', 'window', 'passage'].includes(item.kind) && item.points.length === 2,
  )) {
    const points = opening.points.map(pixel),
      ox = points[1].x - points[0].x,
      oy = points[1].y - points[0].y,
      span = Math.hypot(ox, oy)
    if (span < 1) continue
    let best: { wall: Candidate; points: Point[]; score: number } | undefined
    for (const wall of walls)
      for (let index = 1; index < wall.points.length; index++) {
        const a = pixel(wall.points[index - 1]),
          b = pixel(wall.points[index]),
          dx = b.x - a.x,
          dy = b.y - a.y,
          length = Math.hypot(dx, dy)
        if (!length || Math.abs((ox * dx + oy * dy) / (span * length)) < 0.98) continue
        const offsets = points.map((point) => ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)
        const tolerance = Math.max(2, ((wall.thickness || 0) * width) / 2)
        if (offsets.some((offset) => offset < -tolerance - 1 || offset > length + tolerance + 1)) continue
        const clamped = offsets.map((offset) => Math.max(0, Math.min(length, offset)))
        if (Math.abs(clamped[1] - clamped[0]) < span * 0.8) continue
        const distances = points.map(
          (point) => Math.abs((point.x - a.x) * dy - (point.y - a.y) * dx) / length,
        )
        if (distances.some((distance) => distance > tolerance)) continue
        const score = Math.max(...distances) + (wall.id === opening.wallId ? 0 : 0.1)
        if (best && score >= best.score) continue
        best = {
          wall,
          score,
          points: offsets.map((offset) => {
            const along = Math.max(0, Math.min(length, offset))
            return { x: (a.x + (dx * along) / length) / width, y: (a.y + (dy * along) / length) / height }
          }),
        }
      }
    if (!best) {
      const rejected =
        opening.wallId &&
        !opening.targetId &&
        result.dispositions?.some(
          (decision) => decision.candidateId === opening.wallId && decision.decision === 'reject',
        )
      if (rejected && (opening.kind === 'door' || opening.kind === 'window')) {
        opening.label ||= `${opening.kind === 'door' ? 'Door' : 'Window'} needs a new host`
        opening.kind = 'unknown'
        opening.confidence = Math.min(opening.confidence, 0.35)
        opening.uncertainties = [
          ...opening.uncertainties,
          'Its source host was explicitly rejected; retain this opening as evidence until a real replacement host is established.',
        ].slice(0, 20)
        delete opening.wallId
        result.warnings = [
          ...result.warnings,
          'An opening on an explicitly rejected source wall remains reviewable evidence; it was not erected without a host.',
        ].slice(0, 100)
        continue
      }
      // An open circulation route cannot punch a horizontal gap into an
      // unrelated diagonal wall. Keep its source guide and leave that route
      // open, rather than fabricating a host or blocking the whole building.
      if (opening.kind === 'passage' && opening.wallId) {
        delete opening.wallId
        opening.uncertainties = [
          ...opening.uncertainties,
          'Open circulation has no parallel enclosing wall; retained as a source guide',
        ].slice(0, 20)
      }
      continue
    }
    if (
      opening.wallId !== best.wall.id ||
      opening.points.some(
        (p, index) =>
          Math.hypot((p.x - best!.points[index].x) * width, (p.y - best!.points[index].y) * height) > 0.1,
      )
    ) {
      opening.uncertainties = [
        ...opening.uncertainties,
        'Opening aligned to an existing measured/proposed host within native pixel tolerance',
      ].slice(0, 20)
    }
    opening.wallId = best.wall.id
    opening.points = best.points
  }
  return result
}
