import type { ModelEntity } from './architectural-model-entities'

const epsilon = 1e-8

function bounds(points: NonNullable<ModelEntity['points']>) {
  if (!points.length) return undefined
  const xs = points.map((point) => point.x),
    ys = points.map((point) => point.y)
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  }
}

export function connected(first: ModelEntity, second: ModelEntity) {
  const firstPoints = first.worldPoints,
    secondPoints = second.worldPoints
  if (!firstPoints?.length || !secondPoints?.length) return false
  const tolerance = Math.max(first.thickness || 0, second.thickness || 0) / 2
  return firstPoints.some((a) =>
    secondPoints.some((b) => Math.hypot(a.x - b.x, a.z - b.z) <= tolerance + epsilon),
  )
}

export function contains(polygon: NonNullable<ModelEntity['points']>, point: { x: number; y: number }) {
  let inside = false
  for (let index = 0, prior = polygon.length - 1; index < polygon.length; prior = index++) {
    const a = polygon[index],
      b = polygon[prior],
      cross = (point.y - a.y) * (b.x - a.x) - (point.x - a.x) * (b.y - a.y)
    if (
      Math.abs(cross) <= epsilon &&
      point.x >= Math.min(a.x, b.x) - epsilon &&
      point.x <= Math.max(a.x, b.x) + epsilon &&
      point.y >= Math.min(a.y, b.y) - epsilon &&
      point.y <= Math.max(a.y, b.y) + epsilon
    )
      return true
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside
  }
  return inside
}

export function spatiallyAdjacent(first: ModelEntity, second: ModelEntity) {
  const a = bounds(first.points || []),
    b = bounds(second.points || [])
  if (!a || !b) return false
  return (
    a.x <= b.x + b.width + epsilon &&
    a.x + a.width + epsilon >= b.x &&
    a.y <= b.y + b.height + epsilon &&
    a.y + a.height + epsilon >= b.y
  )
}

function centerOf(entity: ModelEntity) {
  const area = bounds(entity.points || [])
  return area ? { x: area.x + area.width / 2, y: area.y + area.height / 2 } : undefined
}

export function overheadAssociated(overhead: ModelEntity, outdoor: ModelEntity) {
  const relatedIds = new Set([outdoor.id, outdoor.sourceCandidateId || '']),
    center = centerOf(outdoor)
  return Boolean(
    overhead.relatedFeatureIds?.some((id) => relatedIds.has(id)) ||
    (overhead.points?.length && center && contains(overhead.points, center)),
  )
}
