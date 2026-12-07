import type { FeatureInventoryEntry } from '../contracts/feature-inventory'

type Bounds = NonNullable<FeatureInventoryEntry['sourceBounds']>

export function spatiallyRelated(first?: Bounds, second?: Bounds) {
  if (!first || !second) return false
  const width = Math.max(
      0,
      Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x),
    ),
    height = Math.max(
      0,
      Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y),
    ),
    intersection = width * height,
    smaller = Math.min(first.width * first.height, second.width * second.height)
  return smaller > 0 && intersection / smaller >= 0.6
}
