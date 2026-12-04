import type { BudgetPhase, RateRange } from '../types'
import { combine, concretePerM3, lab, mat } from '../rates/composites'
import { addRanges } from '../format'
import * as a from '../assumptions'
import {
  EXTERNAL_ALLOWANCE_SHARE,
  PRELIMINARIES_SHARE,
  line,
  multiply,
  phase,
  type CostContext,
} from './shared'

/** External works and preliminaries, both priced as a share of what came before. */
export function sitePhases(ctx: CostContext, wallWorks: RateRange, worksBefore: RateRange): BudgetPhase[] {
  const { t, card, site } = ctx
  const external = phase('external', 'External works', [
    t.fenceLength > 0
      ? line(
          'Boundary fence',
          'm',
          t.fenceLength,
          site(
            combine([
              { rate: mat(card, 'block225'), qty: t.fenceHeight * a.BLOCKS_PER_M2 },
              { rate: lab(card, 'blockworkM2'), qty: t.fenceHeight },
              { rate: concretePerM3(card), qty: 0.06 },
            ]),
          ),
          `${t.fenceHeight} m high, piers every ${a.FENCE_BLOCK_COLUMNS_SPACING} m`,
        )
      : line(
          'Apron and drainage around walls',
          'm',
          t.perimeter,
          site(combine([{ rate: concretePerM3(card), qty: 0.06 }])),
          '0.6 m concrete apron',
        ),
    line(
      'Site allowance: steps, edges, clearing',
      'allowance',
      1,
      multiply(wallWorks, EXTERNAL_ALLOWANCE_SHARE),
      '3% of substructure and walls',
    ),
  ])
  const worksSoFar = addRanges(worksBefore, external.subtotal)
  const preliminaries = phase('preliminaries', 'Preliminaries and site setup', [
    line(
      'Setting out, storage, waste, temporary services',
      'allowance',
      1,
      multiply(worksSoFar, PRELIMINARIES_SHARE),
      '2 to 3.5% of the building works',
    ),
  ])
  return [external, preliminaries]
}

/** The share of the works spent before external works begin. */
export const worksThroughWalls = (phases: BudgetPhase[]): RateRange =>
  addRanges(...phases.slice(0, 2).map((entry) => entry.subtotal))
