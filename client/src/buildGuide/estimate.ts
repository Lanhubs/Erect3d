import type { BudgetPhase, BuildPlan, Estimate, EstimateInput, RateRange } from './types'
import { takeoff } from './takeoff'
import { materialTakeoff, materialLines } from './materials'
import { phaseCosts, closingPhases } from './costs'
import { programme, withCashflow } from './programme'
import { readiness } from './readiness'
import { schedules } from './schedules'
import { buildStageGuide } from './guide'
import { rateCard } from './rates'
import { applyOverrides } from './rates/overrides'
import { addRanges, perUnit } from './format'
import { roomArea } from '../geometry/math'

const SHELL_PHASES = ['substructure', 'superstructure', 'roof', 'openings']

const subtotalOf = (phases: BudgetPhase[], ids?: string[]): RateRange =>
  addRanges(...phases.filter((phase) => !ids || ids.includes(phase.id)).map((phase) => phase.subtotal))

/** The whole deterministic estimate. No network, no AI — the same input always gives the same output. */
export function buildEstimate(input: EstimateInput): Estimate {
  const t = takeoff(input.building)
  const card = applyOverrides(rateCard(input.plan.country), input.plan.overrides)
  const onGrade = (input.building.levels[0]?.elevation ?? 0) < 0.2
  const m = materialTakeoff(t, onGrade)
  const phases = phaseCosts(t, m, card, input.plan)
  const works = subtotalOf(phases)
  const closing = closingPhases(input.plan, works)
  const allowances = subtotalOf([closing[0]])
  const contingency = subtotalOf([closing[1]])
  const total = addRanges(works, allowances, contingency)
  const tierPlan = (tier: BuildPlan['tier']): BuildPlan => ({ ...input.plan, tier })
  const standard = subtotalOf(phaseCosts(t, m, card, tierPlan('standard')))
  const premium = subtotalOf([...phaseCosts(t, m, card, tierPlan('premium'))])
  const shell = subtotalOf(phaseCosts(t, m, card, tierPlan('standard')), SHELL_PHASES)
  const prog = withCashflow(programme(t, m, input.plan), [...phases, ...closing])
  const checks = readiness(input.building, t)
  if (works.low + works.high === 0)
    checks.push({
      id: 'rates',
      status: 'warn',
      message:
        'Every price is zero. Open the Rates tab and enter your local prices before you use any figure here.',
    })
  const interpretedModel = {
    buildingName: input.building.name.trim() || 'Building',
    floors: input.building.levels.map((level, index) => {
      const rooms = level.rooms.map((room, roomIndex) => ({
        name: room.name.trim() || `Room ${roomIndex + 1}`,
        ...(room.category ? { category: room.category } : {}),
        area: roomArea(room),
      }))
      return {
        ...(level.sourceId ? { sourceId: level.sourceId } : {}),
        name: level.name.trim() || `Floor ${index + 1}`,
        elevation: level.elevation,
        ...(level.floorToFloorHeight !== undefined
          ? { floorToFloorHeight: level.floorToFloorHeight }
          : {}),
        roomArea: rooms.reduce((sum, room) => sum + room.area, 0),
        rooms,
        walls: level.walls.length,
        doors: level.doors.length,
        windows: level.windows.length,
        passages: level.passages?.length ?? 0,
        columns: level.columns?.length ?? 0,
        stairs: level.stairs?.length ?? 0,
        ramps: level.ramps?.length ?? 0,
      }
    }),
    ...(t.roofShape !== 'none'
      ? { roof: { shape: t.roofShape, material: t.roofMaterial, pitch: t.roofPitch } }
      : {}),
  }
  return {
    plan: input.plan,
    card: {
      id: card.id,
      country: card.country,
      currency: card.currency,
      symbol: card.symbol,
      asOf: card.asOf,
      source: card.source,
    },
    readiness: checks,
    interpretedModel,
    summary: {
      floorArea: t.floorArea,
      grossArea: Math.max(t.grossArea, t.footprint),
      storeys: t.storeys,
      roofArea: t.roofArea,
      wallArea: t.wallArea,
      perimeter: t.perimeter,
    },
    budget: [...phases, ...closing],
    totals: {
      works,
      contingency,
      allowances,
      total,
      perM2: perUnit(total, t.floorArea),
      tiers: { shell, standard, premium },
    },
    materials: materialLines(m),
    programme: prog,
    schedules: schedules(t),
    guide: buildStageGuide(t, m, input.plan, input.building),
  }
}
