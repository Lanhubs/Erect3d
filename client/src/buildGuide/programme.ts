import type { BuildPlan, Programme, ProgrammePhase, RateRange } from './types'
import type { Takeoff } from './takeoff'
import type { MaterialTakeoff } from './materials'

/** Crew variability band around the productivity norms below. */
const BAND = { low: 0.8, high: 1.35 }
/** Productivity norms per crew-day; rule of thumb, not a contract promise. */
const PER_DAY = {
  excavationM3: 12,
  concreteM3: 3,
  blockworkM2: 12,
  plasterM2: 10,
  roofM2: 25,
  doorsPerDay: 4,
  windowM2: 6,
  electricalPoints: 8,
  plumbingPoints: 6,
  floorM2: 8,
  paintM2: 40,
  ceilingM2: 15,
  fenceM: 8,
  apronM: 10,
} as const
const FIVE_DAY_WEEK = 5

const days = (quantity: number, perDay: number) => (quantity > 0 && perDay > 0 ? quantity / perDay : 0)

function weeks(daysValue: number, extra = 1): RateRange {
  const base = (daysValue / FIVE_DAY_WEEK) * extra
  return { low: Math.max(0.5, base * BAND.low), high: Math.max(0.5, base * BAND.high) }
}

export function programme(t: Takeoff, m: MaterialTakeoff, plan: BuildPlan): Programme {
  const access = plan.access === 'poor' ? 1.15 : 1
  const delivery = plan.delivery === 'contractor' ? 0.85 : 1
  const wet = plan.season === 'wet'
  const substructureDays =
    days(
      m.excavation,
      PER_DAY.excavationM3 * (plan.ground === 'rocky' ? 0.45 : plan.ground === 'slope' ? 0.75 : 1),
    ) +
    days(m.concreteFootings + m.concreteSlab, PER_DAY.concreteM3) +
    days(t.footingLength * 0.9, PER_DAY.blockworkM2)
  const concreteDays = days(m.concreteRingBeam + m.concreteColumns + m.concreteLintels, PER_DAY.concreteM3)
  const superstructureDays =
    days(t.wallArea, PER_DAY.blockworkM2) + concreteDays + days(m.plasterArea, PER_DAY.plasterM2)
  const roofDays = days(t.roofArea, PER_DAY.roofM2)
  const openingsDays = days(m.doors, PER_DAY.doorsPerDay) + days(m.windowArea, PER_DAY.windowM2)
  const servicesDays =
    days(m.electricalPoints, PER_DAY.electricalPoints) + days(m.plumbingPoints, PER_DAY.plumbingPoints)
  const finishesDays =
    days(t.floorArea, PER_DAY.floorM2) +
    days(m.plasterArea + t.floorArea, PER_DAY.paintM2) +
    days(m.ceiling, PER_DAY.ceilingM2)
  const externalDays = days(t.fenceLength, PER_DAY.fenceM) + days(t.perimeter, PER_DAY.apronM)

  const phases: ProgrammePhase[] = [
    {
      id: 'substructure',
      label: 'Foundations and ground slab',
      crew: '1 mason + 3 labourers',
      weeks: weeks(substructureDays, access * delivery * (wet ? 1.1 : 1)),
      dependsOn: 'setting out',
    },
    {
      id: 'superstructure',
      label: 'Walls, columns, ring beam, plaster',
      crew: '2 masons + 4 labourers',
      weeks: weeks(superstructureDays, access * delivery),
      dependsOn: 'substructure',
    },
    {
      id: 'roof',
      label: 'Roof structure and covering',
      crew: '1 carpenter + 2 roofers',
      weeks: weeks(roofDays, access * delivery * (wet ? 1.15 : 1)),
      dependsOn: 'superstructure',
    },
    {
      id: 'openings',
      label: 'Doors and windows',
      crew: '1 carpenter',
      weeks: weeks(openingsDays, delivery),
      dependsOn: 'superstructure',
    },
    {
      id: 'services',
      label: 'Electrical and plumbing',
      crew: '1 electrician + 1 plumber',
      weeks: weeks(servicesDays, delivery),
      dependsOn: 'roof',
    },
    {
      id: 'finishes',
      label: 'Screed, tiles, ceiling, paint',
      crew: '2 tilers + 2 painters',
      weeks: weeks(finishesDays, access * delivery * (wet ? 1.05 : 1)),
      dependsOn: 'services',
    },
    {
      id: 'external',
      label: 'External works and drainage',
      crew: '2 labourers + 1 mason',
      weeks: weeks(externalDays, access * delivery * (wet ? 1.2 : 1)),
      dependsOn: 'roof',
    },
  ]
  const total = {
    low: phases.reduce((sum, phase) => sum + phase.weeks.low, 0),
    high: phases.reduce((sum, phase) => sum + phase.weeks.high, 0),
  }
  return {
    phases,
    total,
    overlapsNote:
      plan.delivery === 'owner'
        ? 'Assumes you work with hired trades full time. Building only at weekends roughly doubles every figure.'
        : 'Phases can overlap by up to 15% with good sequencing; permit delays and rain are not included.',
    cashflow: [],
  }
}

/** Fill the cash-flow curve from the budget, in build order. */
export function withCashflow(
  programme: Programme,
  phases: { id: string; label: string; subtotal: RateRange }[],
): Programme {
  const order = programme.phases.map((phase) => phase.id)
  const byId = new Map(phases.map((phase) => [phase.id, phase]))
  const extra = [...phases].filter((phase) => !order.includes(phase.id))
  const sequence = [...order.map((id) => byId.get(id)).filter(Boolean), ...extra] as {
    id: string
    label: string
    subtotal: RateRange
  }[]
  const grand = sequence.reduce((sum, phase) => sum + (phase.subtotal.low + phase.subtotal.high) / 2, 0)
  let cumulative = 0
  const cashflow = sequence.map((phase) => {
    const share = grand > 0 ? (phase.subtotal.low + phase.subtotal.high) / 2 / grand : 0
    cumulative += share
    return { id: phase.id, label: phase.label, share, cumulative }
  })
  return { ...programme, cashflow }
}
