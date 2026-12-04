import type { Building } from '../domain/types'
import * as a from './assumptions'
import { PHASE_GUIDE } from './guideText'
import type { MaterialTakeoff } from './materials'
import type { Takeoff } from './takeoff'
import type { BuildPlan, GuidePhase, GuideTask } from './types'

const n = (v: number, digits = 1) => v.toFixed(digits)

function stageContext(
  id: string,
  t: Takeoff,
  m: MaterialTakeoff,
  plan: BuildPlan,
  building?: Building,
): { tasks: GuideTask[]; verified: string[]; assumed: string[] } {
  const levels = building?.levels.length ?? t.storeys
  switch (id) {
    case 'before':
      return {
        tasks: [
          ...(plan.access === 'poor'
            ? [
                {
                  text: 'Arrange smaller rigid trucks or shuttle deliveries to avoid site access delays.',
                  trade: 'you',
                },
              ]
            : []),
          ...(plan.season === 'wet'
            ? [
                {
                  text: 'Erect a dry tarpaulin or blockwork store on pallets before bulk cement arrives.',
                  trade: 'you + labourers',
                },
              ]
            : []),
        ],
        verified: [`${levels} storey(s)`, `${n(t.footprint)} m² footprint`, `${n(t.perimeter)} m perimeter`],
        assumed: [
          `Site access: ${plan.access}; season: ${plan.season}; delivery: ${plan.delivery}`,
          `Diagonal setting-out tolerance of 20 mm`,
        ],
      }
    case 'substructure':
      return {
        tasks: [
          ...(plan.ground === 'rocky'
            ? [
                {
                  text: 'Allow rock-breaking equipment in trenches and verify clean bearing on sound strata.',
                  trade: 'mason',
                },
              ]
            : plan.ground === 'slope'
              ? [
                  {
                    text: 'Step foundation trenches carefully along the slope with overlapping laps at steps.',
                    trade: 'mason',
                  },
                ]
              : []),
        ],
        verified: [`${n(t.footingLength)} m footing wall length`, `${t.columns} column pad base(s)`],
        assumed: [
          `Ground: ${plan.ground}; footing ${a.FOOTING_WIDTH} m × ${a.FOOTING_DIG_DEPTH} m trench; slab ${a.OVERSITE_DEPTH} m`,
          `Est. ${n(m.excavation)} m³ excavation, ${n(m.concreteFootings + m.concreteSlab)} m³ concrete`,
        ],
      }
    case 'superstructure':
      return {
        tasks: [
          ...(levels > 1
            ? [
                {
                  text: `Prop and cast suspended upper floor formwork (${levels} levels total); cure 14–21 days before striking props.`,
                  trade: 'carpenter + mason',
                },
              ]
            : []),
          ...(t.stairs > 0
            ? [
                {
                  text: `Cast ${t.stairs} reinforced staircase flight(s) tied cleanly into floor slab starter bars.`,
                  trade: 'mason + steel fixer',
                },
              ]
            : []),
        ],
        verified: [
          `${n(t.wallAreaExterior)} m² net exterior wall, ${n(t.wallAreaInterior)} m² net interior wall`,
          `${t.columns} column(s), ${t.stairs} stair(s)`,
        ],
        assumed: [
          `${a.BLOCKS_PER_M2} blocks/m² (+${Math.round(a.MASONRY_WASTE * 100)}% waste); ring beam ${a.RING_BEAM_WIDTH} m × ${a.RING_BEAM_DEPTH} m`,
          `${Math.ceil(m.blocks225 + m.blocks150)} superstructure blocks; ${Math.ceil(m.steel)} kg rebar`,
        ],
      }
    case 'roof':
      return {
        tasks: [
          ...(t.roofShape === 'flat'
            ? [
                {
                  text: 'Verify waterproofing screed falls at least 1:80 toward roof outlets and test ponding.',
                  trade: 'mason + waterproofer',
                },
              ]
            : []),
        ],
        verified: [`Roof: ${t.roofShape} at ${n(t.roofPitch, 0)}° pitch`, `${n(t.roofArea)} m² roof area`],
        assumed: [
          `Covering: ${m.roofKind} (+${Math.round(a.ROOF_WASTE * 100)}% waste) = ${n(m.roofCovering)} m²`,
          `Timber norm ${a.TIMBER_M3_PER_ROOF_M2} m³/m² = ${n(m.roofTimber, 2)} m³ structural timber`,
        ],
      }
    case 'openings':
      return {
        tasks: [],
        verified: [`${t.doors} door(s), ${t.windows} window(s) (${n(m.windowArea)} m² glazing)`],
        assumed: [
          `Finish tier: ${plan.tier}; ${a.LINTEL_BEARING * 1000} mm lintel bearing per jamb`,
          'Standard pre-plaster chase & threshold heights',
        ],
      }
    case 'services':
      return {
        tasks: [
          ...(plan.mains === 'none'
            ? [
                {
                  text: 'Include borehole/storage tank sizing and inverter/solar distribution board wiring before second fix.',
                  trade: 'electrician + plumber',
                },
              ]
            : []),
        ],
        verified: [`${t.rooms.length} room(s), ${t.bathrooms} bathroom(s), ${t.kitchens} kitchen(s)`],
        assumed: [
          `Mains: ${plan.mains}; ${m.electricalPoints} electrical & ${m.plumbingPoints} plumbing points estimated`,
          `${m.septic} septic/soakaway system(s), ${m.tanks} storage tank(s)`,
        ],
      }
    case 'finishes':
      return {
        tasks: [
          ...(plan.season === 'wet'
            ? [
                {
                  text: 'Allow extra drying days and test wall moisture before applying primer in wet weather.',
                  trade: 'painter',
                },
              ]
            : []),
        ],
        verified: [`${n(t.floorArea)} m² room floor area, ${n(m.ceiling)} m² interior ceiling area`],
        assumed: [
          `Paint (${a.PAINT_COATS} coats at ${a.PAINT_M2_PER_LITRE_PER_COAT} m²/L) = ${Math.ceil(m.paint)} L`,
          `Tile area ${n(m.tiles)} m² (+${Math.round(a.TILE_WASTE * 100)}% waste), screed ${Math.ceil(m.screedBags)} cement bags`,
        ],
      }
    case 'external':
      return {
        tasks: [],
        verified: [
          t.fenceLength > 0 ? `${n(t.fenceLength)} m boundary fence` : 'No boundary fence modelled',
          `${n(t.perimeter)} m apron drainage perimeter`,
        ],
        assumed: [
          t.fenceLength > 0
            ? `${Math.ceil(m.fenceBlocks)} fence blocks & ${m.fenceColumns} piers at ${a.FENCE_BLOCK_COLUMNS_SPACING} m spacing`
            : 'Site apron falls 1:50 away from exterior wall base',
        ],
      }
    default:
      return { tasks: [], verified: [], assumed: [] }
  }
}

/** Builds an 8-stage model-specific construction playbook distinguishing verified measurements from assumptions. */
export function buildStageGuide(
  t: Takeoff,
  m: MaterialTakeoff,
  plan: BuildPlan,
  building?: Building,
): GuidePhase[] {
  return PHASE_GUIDE.map((phase) => {
    const extra = stageContext(phase.id, t, m, plan, building)
    return {
      ...phase,
      tasks: [...phase.tasks, ...extra.tasks],
      verified: extra.verified,
      assumed: extra.assumed,
    }
  })
}
