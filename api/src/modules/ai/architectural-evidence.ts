import type { Candidate } from '../../contracts/analysis'
import type { IntelligenceInput } from './provider'

type Box = { left: number; top: number; right: number; bottom: number }
type Relation = {
  featureId: string
  relatedFeatureId: string
  relation: 'hosted-by' | 'overlaps' | 'contains' | 'contained-by' | 'near'
  distancePixels: number
}

function box(candidate: Candidate, width: number, height: number): Box | undefined {
  if (!candidate.points.length) return undefined
  const xs = candidate.points.map((point) => point.x * width),
    ys = candidate.points.map((point) => point.y * height)
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  }
}

function center(bounds: Box) {
  return { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 }
}

function overlap(a: Box, b: Box) {
  return {
    width: Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)),
    height: Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)),
  }
}

export function spatialRelationships(candidates: Candidate[], width: number, height: number): Relation[] {
  const radius = Math.max(24, Math.min(width, height) * 0.035),
    cells = new Map<string, number[]>(),
    boxes = candidates.map((candidate) => box(candidate, width, height)),
    centers = boxes.map((bounds) => (bounds ? center(bounds) : undefined)),
    ids = new Set(candidates.map((candidate) => candidate.id)),
    cellKey = (x: number, y: number) => `${Math.floor(x / radius)}:${Math.floor(y / radius)}`

  centers.forEach((point, index) => {
    if (!point) return
    const key = cellKey(point.x, point.y),
      cell = cells.get(key) || []
    cell.push(index)
    cells.set(key, cell)
  })

  const relations: Relation[] = []
  for (let index = 0; index < candidates.length && relations.length < 4000; index++) {
    const candidate = candidates[index],
      bounds = boxes[index],
      point = centers[index]
    if (!bounds || !point) continue
    const nearest: Relation[] = []
    if (candidate.wallId && ids.has(candidate.wallId))
      nearest.push({
        featureId: candidate.id,
        relatedFeatureId: candidate.wallId,
        relation: 'hosted-by',
        distancePixels: 0,
      })
    const cx = Math.floor(point.x / radius),
      cy = Math.floor(point.y / radius)
    for (let x = cx - 2; x <= cx + 2; x++)
      for (let y = cy - 2; y <= cy + 2; y++)
        for (const relatedIndex of cells.get(`${x}:${y}`) || []) {
          if (relatedIndex === index) continue
          const other = boxes[relatedIndex],
            otherCenter = centers[relatedIndex]
          if (!other || !otherCenter) continue
          const distancePixels = Math.hypot(point.x - otherCenter.x, point.y - otherCenter.y)
          if (distancePixels > radius * 1.5) continue
          const common = overlap(bounds, other),
            area = common.width * common.height,
            ownArea = (bounds.right - bounds.left) * (bounds.bottom - bounds.top),
            otherArea = (other.right - other.left) * (other.bottom - other.top),
            contains =
              point.x >= other.left &&
              point.x <= other.right &&
              point.y >= other.top &&
              point.y <= other.bottom,
            containedBy =
              otherCenter.x >= bounds.left &&
              otherCenter.x <= bounds.right &&
              otherCenter.y >= bounds.top &&
              otherCenter.y <= bounds.bottom
          nearest.push({
            featureId: candidate.id,
            relatedFeatureId: candidates[relatedIndex].id,
            relation:
              contains && ownArea < otherArea
                ? 'contained-by'
                : containedBy && otherArea < ownArea
                  ? 'contains'
                  : area > 0
                    ? 'overlaps'
                    : 'near',
            distancePixels,
          })
        }
    const unique = new Map(nearest.map((relation) => [relation.relatedFeatureId, relation]))
    relations.push(
      ...[...unique.values()]
        .sort(
          (a, b) =>
            Number(a.relation !== 'hosted-by') - Number(b.relation !== 'hosted-by') ||
            a.distancePixels - b.distancePixels,
        )
        .slice(0, 5),
    )
  }
  return relations
}

function line(candidate: Candidate) {
  return {
    id: candidate.id,
    kind: candidate.kind,
    points: candidate.points,
    thickness: candidate.thickness,
    confidence: candidate.confidence,
    treadCount: candidate.treadCount,
    evidence: candidate.evidence,
    uncertainties: candidate.uncertainties,
  }
}

export function architecturalEvidence(input: IntelligenceInput) {
  const candidates = input.candidates,
    solidLines = candidates.filter(
      (candidate) =>
        candidate.id.startsWith('cv_wall_') ||
        candidate.id.startsWith('cv_edge_') ||
        candidate.id.startsWith('vx_'),
    ),
    dashedLines = candidates.filter((candidate) => candidate.id.startsWith('cv_dash_')),
    thinFeatures = candidates.filter((candidate) => candidate.id.startsWith('cv_feature_')),
    symbols = candidates.filter((candidate) => candidate.id.startsWith('cv_detail_')),
    relationships = spatialRelationships(candidates, input.width, input.height)

  return {
    coordinateSystem: 'normalized-image-top-left',
    dimensions: { width: input.width, height: input.height },
    scale: input.calibration,
    solidLines: solidLines.map(line),
    dashedLines: dashedLines.map(line),
    thinFeatures: thinFeatures.map(line),
    symbols: symbols.map(line),
    relationships,
    counts: {
      solidLines: solidLines.length,
      dashedLines: dashedLines.length,
      thinFeatures: thinFeatures.length,
      symbols: symbols.length,
      relationships: relationships.length,
    },
  }
}
