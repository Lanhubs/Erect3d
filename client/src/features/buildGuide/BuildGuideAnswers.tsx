import { moneyRange, weeksRange } from '../../buildGuide/format'
import { summaryLine } from '../../buildGuide/export'
import type { Estimate } from '../../buildGuide/types'
import type { Building } from '../../domain/types'
import type { BuildPlan } from '../../buildGuide/types'
import { BuildGuideBuildForm } from './BuildGuideBuildForm'
import { BuildGuideSiteForm } from './BuildGuideSiteForm'

/** Step one and two: the model check and the questions. */
export function BuildGuideAnswers({
  building,
  draft,
  setDraft,
  estimate,
  readOnly,
  onGenerate,
  onClose,
}: {
  building: Building
  draft: BuildPlan
  setDraft: (plan: BuildPlan) => void
  estimate: Estimate
  readOnly: boolean
  onGenerate: () => void
  onClose: () => void
}) {
  return (
    <div className="build-guide-body">
      <section>
        <h3>Your building, as drawn</h3>
        <p className="build-guide-note">{summaryLine(estimate)}</p>
        <div className="build-guide-readiness">
          {estimate.readiness.map((check) => (
            <p key={check.id} className={check.status}>
              {check.status === 'warn' ? '⚠ ' : '✓ '}
              {check.message}
            </p>
          ))}
        </div>
      </section>
      <BuildGuideSiteForm draft={draft} setDraft={setDraft} />
      <BuildGuideBuildForm draft={draft} setDraft={setDraft} />
      <p className="build-guide-note">
        First look with these answers:{' '}
        {moneyRange(estimate.card.symbol || estimate.card.currency, estimate.totals.total)} ·{' '}
        {weeksRange(estimate.programme.total)}. Rates stay fully editable in the results.
      </p>
      <div className="build-guide-actions">
        <button className="primary" disabled={readOnly} onClick={onGenerate}>
          {readOnly ? 'Read only, cannot save answers' : 'Create my build guide'}
        </button>
        <button onClick={onClose}>Cancel</button>
      </div>
      {readOnly && (
        <p className="build-guide-warning">
          This project is read only, so your answers cannot be saved to it.
        </p>
      )}
      <p className="build-guide-note">
        The guide is built from {building.name || 'this building'} as currently drawn. Change the model and
        the numbers change.
      </p>
    </div>
  )
}
