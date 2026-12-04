import type { Candidate } from '../../contracts/analysis'

// Keep native feature hints bounded and spatially distributed; they are evidence, not geometry.
export function compactSourceFeatures(items: Candidate[]) {
  const features = items.filter(
    (item) => item.id.startsWith('cv_feature_') || item.id.startsWith('cv_dash_'),
  )
  const swings = features.filter((item) => item.evidence.includes('swing')).slice(0, 128),
    dashed = features.filter((item) => item.id.startsWith('cv_dash_')).slice(0, 64),
    rest = features.filter((item) => !swings.includes(item) && !item.id.startsWith('cv_dash_')),
    budget = 256 - swings.length - dashed.length
  const selected = [
    ...swings,
    ...dashed,
    ...Array.from(
      { length: Math.min(budget, rest.length) },
      (_, i) => rest[Math.floor((i * rest.length) / Math.min(budget, rest.length))],
    ),
  ]
  return selected.map((item) => [
    item.id,
    ...item.points.flatMap((point) => [Number(point.x.toFixed(6)), Number(point.y.toFixed(6))]),
    item.id.startsWith('cv_dash_')
      ? 'dashed-line'
      : item.evidence.includes('swing')
        ? 'swing'
        : 'thin-line',
  ])
}
