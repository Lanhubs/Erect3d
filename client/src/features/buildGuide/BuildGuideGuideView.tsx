import { quantity, weeksRange } from '../../buildGuide/format'
import type { Estimate } from '../../buildGuide/types'

/** Programme, shopping list and the trade-by-trade playbook. */
export function BuildGuideGuideView({
  estimate,
  view,
}: {
  estimate: Estimate
  view: 'programme' | 'materials' | 'guide'
}) {
  if (view === 'programme')
    return (
      <div>
        <table className="build-guide-table">
          <thead>
            <tr>
              <th>Phase</th>
              <th>Crew</th>
              <th className="num">Duration</th>
              <th>After</th>
            </tr>
          </thead>
          <tbody>
            {estimate.programme.phases.map((phase) => (
              <tr key={phase.id}>
                <td>{phase.label}</td>
                <td>{phase.crew}</td>
                <td className="num">{weeksRange(phase.weeks)}</td>
                <td>{phase.dependsOn ?? 'Starts first'}</td>
              </tr>
            ))}
            <tr>
              <td>
                <b>Total</b>
              </td>
              <td />
              <td className="num">
                <b>{weeksRange(estimate.programme.total)}</b>
              </td>
              <td />
            </tr>
          </tbody>
        </table>
        <p className="build-guide-note">{estimate.programme.overlapsNote}</p>
      </div>
    )
  if (view === 'materials')
    return (
      <table className="build-guide-table">
        <thead>
          <tr>
            <th>Material</th>
            <th className="num">Quantity</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {estimate.materials.map((entry) => (
            <tr key={entry.label}>
              <td>{entry.label}</td>
              <td className="num">{quantity(entry.quantity, entry.unit)}</td>
              <td>{entry.note ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )
  return (
    <div>
      {estimate.guide.map((phase) => (
        <section key={phase.id} className="build-guide-phase">
          <h3>
            {phase.label}: {phase.who}
          </h3>
          <ol>
            {phase.tasks.map((task, index) => (
              <li key={index}>
                {task.text}
                {task.trade && task.trade !== 'you' ? <i> ({task.trade})</i> : null}
              </li>
            ))}
          </ol>
          {phase.verified?.length ? (
            <p className="build-guide-note">
              <b>Verified from model:</b> {phase.verified.join(' · ')}
            </p>
          ) : null}
          {phase.assumed?.length ? (
            <p className="build-guide-note">
              <b>Assumed norms:</b> {phase.assumed.join(' · ')}
            </p>
          ) : null}
          <p>
            <b>Check before moving on:</b> {phase.checks.join(' · ')}
          </p>
          {phase.safety?.length ? (
            <p>
              <b>Safety:</b> {phase.safety.join(' · ')}
            </p>
          ) : null}
          {phase.verify && <p className="build-guide-warning">{phase.verify}</p>}
        </section>
      ))}
      <p className="build-guide-note">
        Trade day rates for briefing and negotiation are on the Rates tab: {estimate.card.country} baselines,{' '}
        {estimate.card.asOf || 'your own prices'}.
      </p>
    </div>
  )
}
