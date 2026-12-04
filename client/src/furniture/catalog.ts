import {
  furnitureLabel,
  furnitureTypes,
  type FurnitureAssetMeta,
  type FurnitureCategory,
  type FurnitureType,
} from './types'
import { furnitureTypeProfiles } from './catalogProfiles'

export const catalogVariants = (type: FurnitureType) =>
  type === 'bed'
    ? ['single', 'double', 'queen', 'king']
    : type === 'sofa'
      ? ['2-seat', '3-seat', 'sectional']
      : type === 'dining-table'
        ? ['4-seat', '6-seat', '8-seat', 'round', 'oval']
        : type === 'coffee-table'
          ? ['standard', 'round', 'oval']
          : ['standard']

export function catalogDimensions(
  type: FurnitureType,
  variant = catalogVariants(type)[0],
): [number, number, number] {
  if (type === 'bed')
    return [
      ({ single: 1, double: 1.4, queen: 1.6, king: 1.9 } as Record<string, number>)[variant] || 1.6,
      2.05,
      1,
    ]
  if (type === 'sofa') return [variant === '2-seat' ? 1.7 : 2.3, variant === 'sectional' ? 1.6 : 0.9, 0.85]
  if (type === 'dining-table')
    return variant === 'round'
      ? [1.25, 1.25, 0.76]
      : [variant === '4-seat' ? 1.3 : variant === '8-seat' ? 2.3 : 1.8, variant === 'oval' ? 1 : 0.9, 0.76]
  if (['armchair', 'office-chair', 'dining-chair'].includes(type)) return [0.6, 0.6, 0.85]
  if (type === 'bathtub') return [0.8, 1.7, 0.6]
  if (type === 'toilet') return [0.42, 0.7, 0.8]
  if (type === 'shower') return [0.9, 0.9, 2]
  if (['refrigerator', 'wardrobe', 'storage-cabinet'].includes(type))
    return [type === 'wardrobe' ? 1.8 : 0.75, 0.65, 2]
  if (type === 'bedside-table') return [0.5, 0.45, 0.5]
  if (type === 'coffee-table') return [1.1, 0.6, 0.42]
  if (type === 'kitchen-island') return [1.8, 0.9, 0.9]
  return [type === 'desk' || type === 'television-unit' ? 1.4 : 0.65, 0.6, 0.85]
}

export function furnitureCatalogEntry(
  type: FurnitureType,
  variant = catalogVariants(type)[0],
): FurnitureAssetMeta {
  const chosen = catalogVariants(type).includes(variant) ? variant : catalogVariants(type)[0]
  return {
    type,
    variant: chosen,
    label: furnitureLabel(type),
    dimensions: catalogDimensions(type, chosen),
    ...furnitureTypeProfiles[type],
  }
}

export function furnitureCatalogByCategory(category?: FurnitureCategory): FurnitureAssetMeta[] {
  const entries = furnitureTypes.flatMap((type) =>
    catalogVariants(type).map((variant) => furnitureCatalogEntry(type, variant)),
  )
  return category ? entries.filter((entry) => entry.category === category) : entries
}
