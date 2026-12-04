import { moneyRange, quantity } from '../../buildGuide/format'
import type { Estimate } from '../../buildGuide/types'

const symbol = (estimate: Estimate) => estimate.card.symbol || estimate.card.currency

/** The money view: totals, cash-flow curve, then every phase line with its basis. */
export function BuildGuideBudget({ estimate }: { estimate: Estimate }) {
  const currency = symbol(estimate)
  return (
    <div>
      <table className="build-guide-table">
        <tbody>
          <tr>
            <th>Building works</th>
            <td className="num">{moneyRange(currency, estimate.totals.works)}</td>
          </tr>
          <tr>
            <th>Fees and permits</th>
            <td className="num">{moneyRange(currency, estimate.totals.allowances)}</td>
          </tr>
          <tr>
            <th>Contingency</th>
            <td className="num">{moneyRange(currency, estimate.totals.contingency)}</td>
          </tr>
          <tr>
            <th>Total ({estimate.card.country})</th>
            <td className="num">
              <b>{moneyRange(currency, estimate.totals.total)}</b>
            </td>
          </tr>
          <tr>
            <th>Per m² of floor</th>
            <td className="num">{moneyRange(currency, estimate.totals.perM2)}</td>
          </tr>
          <tr>
            <th>Shell only (structure to roof and openings)</th>
            <td className="num">{moneyRange(currency, estimate.totals.tiers.shell)}</td>
          </tr>
          <tr>
            <th>Standard finish, whole building</th>
            <td className="num">{moneyRange(currency, estimate.totals.tiers.standard)}</td>
          </tr>
          <tr>
            <th>Premium finish, whole building</th>
            <td className="num">{moneyRange(currency, estimate.totals.tiers.premium)}</td>
          </tr>
        </tbody>
      </table>
      <h3>When the money is needed</h3>
      <div className="build-guide-cashflow">
        {estimate.programme.cashflow.map((step) => (
          <div key={step.id}>
            <span>{step.label}</span>
            <span className="num">{Math.round(step.cumulative * 100)}% spent</span>
            <span className="bar">
              <i style={{ width: `${Math.min(100, step.cumulative * 100)}%` }} />
            </span>
          </div>
        ))}
      </div>
      <p className="build-guide-note">{estimate.programme.overlapsNote}</p>
      <h3>Phases</h3>
      {estimate.budget.map((phase) => (
        <section key={phase.id} className="build-guide-phase">
          <h3>{phase.label}</h3>
          <table className="build-guide-table">
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">Qty</th>
                <th className="num">Cost range</th>
              </tr>
            </thead>
            <tbody>
              {phase.lines.map((entry) => (
                <tr key={entry.label}>
                  <td>{entry.label}</td>
                  <td className="num">{quantity(entry.quantity, entry.unit)}</td>
                  <td className="num">{moneyRange(currency, entry.cost)}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <b>Subtotal</b>
                </td>
                <td />
                <td className="num">
                  <b>{moneyRange(currency, phase.subtotal)}</b>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="build-guide-basis">
            {phase.lines.map((entry) => `${entry.label}: ${entry.basis}`).join(' · ')}
          </p>
          {phase.note && <p className="build-guide-note">{phase.note}</p>}
        </section>
      ))}
    </div>
  )
}
