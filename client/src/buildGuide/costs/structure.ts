import type { BudgetPhase } from '../types'
import {
  blockworkPerM2,
  concretePerM3,
  lab,
  mat,
  plasterPerM2BothFaces,
  roofPerM2,
  steelPerKg,
} from '../rates/composites'
import { scaleRange } from '../format'
import * as a from '../assumptions'
import { line, phase, siteFactor, type CostContext } from './shared'

const GROUND_FACTOR = { flat: 1, slope: 1.15, rocky: 1.35, unknown: 1.1 } as const

/** Substructure, superstructure and the roof. */
export function structurePhases(ctx: CostContext): BudgetPhase[] {
  const { t, m, card, plan, site } = ctx
  const ground = GROUND_FACTOR[plan.ground]
  const concrete = concretePerM3(card)
  const substructure = phase('substructure', 'Substructure and foundations', [
    line(
      'Excavate foundation trenches',
      'm³',
      m.excavation,
      scaleRange(lab(card, 'excavationM3'), ground * siteFactor(plan, false)),
      `${m.footingLength.toFixed(0)} m of wall, 0.8 m trench, 0.6 m deep; ${plan.ground} ground`,
    ),
    line(
      'Strip footings and column bases, 1:2:4',
      'm³',
      m.concreteFootings,
      site(concrete),
      '600 mm wide × 250 mm deep under walls',
    ),
    line(
      'Foundation blockwork to ground level',
      'm²',
      m.footingLength * a.FOUNDATION_WALL_HEIGHT,
      site(blockworkPerM2(card, '225')),
      `${a.FOUNDATION_WALL_HEIGHT} m of 9-inch wall below ground`,
    ),
    line(
      'Reinforcement in footings',
      'kg',
      m.footingLength * a.STEEL_KG_PER_M_FOOTING,
      site(steelPerKg(card)),
      '4 × 12 mm bars per footing run',
    ),
    line(
      'Hardcore filling under slab',
      'm³',
      m.hardcore,
      site(mat(card, 'aggregate')),
      `${a.HARDCORE_DEPTH} m layer, priced as aggregate`,
    ),
    line(
      'Oversite concrete slab',
      'm³',
      m.concreteSlab,
      site(concrete),
      `${a.OVERSITE_DEPTH} m over the footprint`,
    ),
  ])
  const superSteel = Math.max(0, m.steel - m.footingLength * a.STEEL_KG_PER_M_FOOTING)
  const superstructure = phase('superstructure', 'Walls, columns and ring beam', [
    line(
      'Exterior blockwork (9-inch)',
      'm²',
      t.wallAreaExterior,
      site(blockworkPerM2(card, '225')),
      'net of openings, all storeys',
    ),
    line(
      'Interior blockwork (6-inch)',
      'm²',
      t.wallAreaInterior,
      site(blockworkPerM2(card, '150')),
      'partitions and internal walls',
    ),
    line(
      'Concrete in ring beam, columns and lintels',
      'm³',
      m.concreteRingBeam + m.concreteColumns + m.concreteLintels,
      site(concrete),
      `${t.columns} column(s), ${Math.max(1, t.doors + t.windows)} lintel(s)`,
    ),
    line(
      'Reinforcement above footing level',
      'kg',
      superSteel,
      site(steelPerKg(card)),
      'ring beam, columns, lintels',
    ),
    line(
      'Formwork and strutting',
      'm²',
      m.formwork,
      site(lab(card, 'formworkM2')),
      'beam sides and column faces',
    ),
    line(
      'Plaster both faces of every wall',
      'm²',
      m.plasterArea,
      site(plasterPerM2BothFaces(card)),
      '12 mm sand-cement render',
    ),
  ])
  const roof = phase(
    'roof',
    'Roof structure and covering',
    [
      line(
        m.roofKind === 'tiles' ? 'Tile roof, structure and covering' : 'Sheet roof, structure and covering',
        'm²',
        t.roofArea,
        site(roofPerM2(card, m.roofKind)),
        `${t.roofShape} roof at ${t.roofPitch.toFixed(0)}°, timber at ${a.TIMBER_M3_PER_ROOF_M2} m³ per m²`,
      ),
    ],
    t.roofArea === 0 ? 'The model has no roof, so nothing is priced here.' : undefined,
  )
  return [substructure, superstructure, roof]
}
