import type { RateCard, RateRange } from '../types'
import * as a from '../assumptions'

export const mat = (card: RateCard, key: string): RateRange => card.materials[key] ?? { low: 0, high: 0 }
export const lab = (card: RateCard, key: string): RateRange => card.labour[key] ?? { low: 0, high: 0 }

/** Sum of quantity × rate across parts; low with low, high with high. */
export function combine(parts: { rate: RateRange; qty: number }[]): RateRange {
  return {
    low: parts.reduce((sum, part) => sum + part.rate.low * part.qty, 0),
    high: parts.reduce((sum, part) => sum + part.rate.high * part.qty, 0),
  }
}

/** One cubic metre of 1:2:4 concrete: materials plus mixing and placing labour. */
export const concretePerM3 = (card: RateCard): RateRange =>
  combine([
    { rate: mat(card, 'cement50kg'), qty: 6.5 },
    { rate: mat(card, 'sand'), qty: 0.45 },
    { rate: mat(card, 'aggregate'), qty: 0.85 },
    { rate: lab(card, 'concreteM3'), qty: 1 },
  ])

export const blockworkPerM2 = (card: RateCard, thickness: '225' | '150'): RateRange => {
  const blocks = thickness === '225' ? mat(card, 'block225') : mat(card, 'block150')
  return combine([
    { rate: blocks, qty: a.BLOCKS_PER_M2 },
    { rate: mat(card, 'cement50kg'), qty: a.BLOCKS_PER_M2 / a.BLOCKS_PER_CEMENT_BAG },
    { rate: mat(card, 'sand'), qty: (a.BLOCKS_PER_M2 / a.BLOCKS_PER_CEMENT_BAG) * a.MORTAR_SAND_PER_BAG },
    { rate: lab(card, 'blockworkM2'), qty: 1 },
  ])
}

/** Rendering both faces of one square metre of wall. */
export const plasterPerM2BothFaces = (card: RateCard): RateRange =>
  combine([
    { rate: mat(card, 'cement50kg'), qty: 2 / a.PLASTER_M2_PER_BAG },
    { rate: mat(card, 'sand'), qty: (2 / a.PLASTER_M2_PER_BAG) * a.PLASTER_SAND_PER_BAG },
    { rate: lab(card, 'plasterM2'), qty: 2 },
  ])

export const screedTilePerM2 = (card: RateCard): RateRange =>
  combine([
    { rate: mat(card, 'tileFloorM2'), qty: 1 + a.TILE_WASTE },
    { rate: mat(card, 'cement50kg'), qty: 1 / a.SCREED_M2_PER_BAG },
    { rate: mat(card, 'sand'), qty: a.SCREED_SAND_PER_M2 },
    { rate: lab(card, 'tileLabourM2'), qty: 1 },
  ])

export const roofPerM2 = (card: RateCard, kind: 'sheets' | 'tiles'): RateRange =>
  combine([
    { rate: mat(card, 'timberM3'), qty: a.TIMBER_M3_PER_ROOF_M2 },
    { rate: kind === 'tiles' ? mat(card, 'roofTileM2') : mat(card, 'roofSheetM2'), qty: 1 + a.ROOF_WASTE },
    { rate: lab(card, 'roofLabourM2'), qty: 1 },
  ])

/** Paint for both wall faces plus the ceiling, three coats, per square metre of wall. */
export const paintPerWallM2 = (card: RateCard): RateRange =>
  combine([
    { rate: mat(card, 'paintLitre'), qty: (3 * a.PAINT_COATS) / a.PAINT_M2_PER_LITRE_PER_COAT },
    { rate: lab(card, 'paintLabourM2'), qty: 3 },
  ])

export const steelPerKg = (card: RateCard): RateRange =>
  combine([
    { rate: mat(card, 'rebarKg'), qty: 1 },
    { rate: lab(card, 'rebarFixKg'), qty: 1 },
  ])
