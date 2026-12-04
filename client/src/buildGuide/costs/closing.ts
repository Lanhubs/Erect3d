import type { BudgetPhase, BuildPlan, CostLine, RateRange } from '../types'
import { addRanges } from '../format'
import { line, multiply } from './shared'

/** Allowance and contingency phases, built once the works subtotal is known. */
export function closingPhases(plan: BuildPlan, works: RateRange): BudgetPhase[] {
  const positive = (value?: number) => (Number.isFinite(value) && (value ?? 0) > 0 ? (value as number) : 0)
  const allowances: CostLine[] = []
  const fees = positive(plan.allowances?.professionalFeesPercent)
  if (fees > 0)
    allowances.push(
      line(
        'Professional fees (architect, engineer, QS)',
        'allowance',
        1,
        multiply(works, { low: fees / 100, high: fees / 100 }),
        `${fees}% of the building works`,
      ),
    )
  const permits = positive(plan.allowances?.permits)
  if (permits > 0)
    allowances.push(
      line('Permits and statutory fees', 'allowance', 1, { low: permits, high: permits }, 'your figure'),
    )
  const other = positive(plan.allowances?.other)
  if (other > 0)
    allowances.push(line('Other allowance', 'allowance', 1, { low: other, high: other }, 'your figure'))
  const contingency = multiply(works, {
    low: plan.contingencyPercent / 100,
    high: plan.contingencyPercent / 100,
  })
  return [
    {
      id: 'allowances',
      label: 'Fees and permits',
      lines: allowances,
      subtotal: addRanges(...allowances.map((entry) => entry.cost)),
    },
    {
      id: 'contingency',
      label: `Contingency (${plan.contingencyPercent}%)`,
      lines: [
        line(
          'Price and quantity risk',
          'allowance',
          1,
          contingency,
          `${plan.contingencyPercent}% of the building works`,
        ),
      ],
      subtotal: contingency,
      note: 'Keep this. Self-builds that spend the contingency early run out of money late.',
    },
  ]
}
