import type { BudgetPhase, BuildPlan, CostLine, RateCard, RateRange } from '../types'
import type { Takeoff } from '../takeoff'
import type { MaterialTakeoff } from '../materials'
import { addRanges } from '../format'

const ACCESS_FACTOR = { good: 1, poor: 1.08 } as const
const DELIVERY_FACTOR = { owner: 1, mixed: 1.08, contractor: 1.18 } as const
export const TIER_FACTOR = { basic: 0.8, standard: 1, premium: 1.6 } as const
export const PRELIMINARIES_SHARE: RateRange = { low: 0.02, high: 0.035 }
export const EXTERNAL_ALLOWANCE_SHARE: RateRange = { low: 0.02, high: 0.04 }

export const line = (
  label: string,
  unit: string,
  quantity: number,
  cost: RateRange,
  basis: string,
  tiered = false,
): CostLine => ({ label, unit, quantity, cost, basis, tiered })

/** An allowance line is priced as a whole; every other line carries a unit rate. */
export const priced = (entry: CostLine): CostLine =>
  entry.unit === 'allowance'
    ? entry
    : { ...entry, cost: { low: entry.cost.low * entry.quantity, high: entry.cost.high * entry.quantity } }

export const multiply = (range: RateRange, share: RateRange): RateRange => ({
  low: range.low * share.low,
  high: range.high * share.high,
})

/** Every works line carries the site factors; only finish lines also carry the tier. */
export function siteFactor(plan: BuildPlan, tiered: boolean) {
  return ACCESS_FACTOR[plan.access] * DELIVERY_FACTOR[plan.delivery] * (tiered ? TIER_FACTOR[plan.tier] : 1)
}

/** Everything a phase needs to price itself. */
export type CostContext = {
  t: Takeoff
  m: MaterialTakeoff
  card: RateCard
  plan: BuildPlan
  site: (cost: RateRange, tiered?: boolean) => RateRange
}

/** The single chokepoint where a unit rate becomes a money line. */
export const phase = (id: string, label: string, lines: CostLine[], note?: string): BudgetPhase => {
  const pricedLines = lines.map(priced)
  return {
    id,
    label,
    lines: pricedLines.filter((entry) => entry.quantity > 0 || entry.unit === 'allowance'),
    subtotal: addRanges(...pricedLines.map((entry) => entry.cost)),
    note,
  }
}
