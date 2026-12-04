import type { BudgetPhase, BuildPlan, RateCard } from '../types'
import type { Takeoff } from '../takeoff'
import type { MaterialTakeoff } from '../materials'
import { addRanges, scaleRange } from '../format'
import { siteFactor, type CostContext } from './shared'
import { structurePhases } from './structure'
import { fitoutPhases } from './fitout'
import { sitePhases, worksThroughWalls } from './site'

export { closingPhases } from './closing'
export { TIER_FACTOR } from './shared'

/** Every works phase, priced from the model, the rate card and the user's answers. */
export function phaseCosts(t: Takeoff, m: MaterialTakeoff, card: RateCard, plan: BuildPlan): BudgetPhase[] {
  const ctx: CostContext = {
    t,
    m,
    card,
    plan,
    site: (cost, tiered = false) => scaleRange(cost, siteFactor(plan, tiered)),
  }
  const structure = structurePhases(ctx)
  const fitout = fitoutPhases(ctx)
  const wallWorks = worksThroughWalls(structure)
  const worksBefore = addRanges(...[...structure, ...fitout].map((entry) => entry.subtotal))
  return [...structure, ...fitout, ...sitePhases(ctx, wallWorks, worksBefore)]
}
