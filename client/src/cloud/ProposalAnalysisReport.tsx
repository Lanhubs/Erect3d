import type { SourceDocument } from '../domain/types'
import {
  featureReviewDecision,
  type FeatureReview,
} from '../../../api/src/contracts/feature-inventory'
import { SourceTextReview } from './SourceTextReview'
import type { Analysis } from './proposalReviewModel'

/** Everything the server said about this reconstruction, before any of it touches the model. */
export function ProposalAnalysisReport({
  analysis,
  source,
  backend,
  rebuilding,
  featureReviews,
  onFeatureReview,
  disabled,
}: {
  analysis: Analysis
  source: SourceDocument
  backend: boolean
  rebuilding: boolean
  featureReviews: Map<string, FeatureReview>
  onFeatureReview: (featureId: string, decision: FeatureReview['decision'], note?: string) => void
  disabled: boolean
}) {
  const inventory = analysis.result?.featureInventory || [],
    unresolved = inventory.filter((entry) => entry.status === 'needs-review' || entry.status === 'detected'),
    unresolvedIds = new Set(unresolved.map((entry) => entry.id)),
    savedReviews = inventory.filter((entry) => entry.reviewDecision),
    statusSummary = [...new Set(inventory.map((entry) => entry.status))]
      .map((status) => `${status}: ${inventory.filter((entry) => entry.status === status).length}`)
      .join(' · ')
  return (
    <>
      <p>
        {analysis.status === 'accepted'
          ? 'Accepted into the model. Use the editor’s Undo action to restore the previous model.'
          : backend
            ? 'Review the source overlay and proposed 3D model. Open detected details if you need to correct an element.'
            : 'Select and review each model change before accepting. Doors and windows need their host walls; unselected changes are discarded.'}
      </p>
      {!!analysis.result?.proposal.warnings.length && (
        <details>
          <summary>Interpretation notes · {analysis.result.proposal.warnings.length}</summary>
          {analysis.result.proposal.warnings.map((warning, i) => (
            <p key={i}>{warning}</p>
          ))}
        </details>
      )}
      {analysis.result?.quality && (
        <details open={analysis.result.quality.status === 'blocked'}>
          <summary>Model completeness checks · {analysis.result.quality.status}</summary>
          {analysis.result.quality.issues.map((issue, i) => (
            <p key={i}>
              {issue.severity === 'error' ? 'Needs correction: ' : ''}
              {issue.message}
            </p>
          ))}
        </details>
      )}
      {inventory.length > 0 && (
        <details open={unresolved.length > 0}>
          <summary>
            Architectural feature inventory · {inventory.length} tracked · {unresolved.length} need review
          </summary>
          <p>
            Status advances from source detection through classification, validation, generation and a successful
            3D preview frame. Unsupported or unresolved source features remain visible for review.
          </p>
          <p>{statusSummary}</p>
          {inventory.slice(0, 100).map((entry) => (
            <div key={entry.id}>
              <p>
                <b>{entry.subtype || entry.category}</b> · {entry.status}
                {entry.confidenceBand ? ` · ${entry.confidenceBand.toUpperCase()} confidence` : ''}
                {entry.buildingName ? ` · ${entry.buildingName}` : ''}
                {entry.levelName ? ` · ${entry.levelName}` : ''}
                {entry.candidateId ? ` · ${entry.candidateId}` : ''}
                {entry.sourceBounds
                  ? ` · source ${Math.round(entry.sourceBounds.x * 100)}%, ${Math.round(entry.sourceBounds.y * 100)}%`
                  : ''}
                <br />
                {entry.evidence}
                {entry.uncertaintyNotes.length > 0 && ` · ${entry.uncertaintyNotes.join(' · ')}`}
              </p>
              {unresolvedIds.has(entry.id) && (
                <p>
                  {entry.subtype === 'overhead-cover'
                    ? 'A possible overhead structure is associated with an exterior space. Should it be included in the interpretation?'
                    : entry.subtype === 'stair'
                      ? 'A staircase has been detected, but its destination level is unclear. Confirm it or leave the connection unresolved.'
                      : `This ${entry.subtype || entry.category} is uncertain. Check it against the source before deciding.`}
                </p>
              )}
              {unresolvedIds.has(entry.id) && (
                <>
                  <label>
                    Review this interpretation
                    <select
                      disabled={disabled}
                      value={
                        featureReviews.get(entry.id)?.decision ||
                        entry.reviewDecision ||
                        'defer'
                      }
                      onChange={(event) => {
                        const decision = featureReviewDecision.parse(event.target.value)
                        const previous =
                          featureReviews.get(entry.id)?.note || entry.reviewNote
                        onFeatureReview(
                          entry.id,
                          decision,
                          decision === 'modify' ? previous : undefined,
                        )
                      }}
                    >
                      <option value="defer">Leave unresolved</option>
                      <option value="confirm">Accept this interpretation</option>
                      <option value="modify">Modify this interpretation</option>
                      <option value="reject">Reject as a false positive</option>
                    </select>
                  </label>
                  {featureReviews.get(entry.id)?.decision === 'modify' && (
                    <label>
                      Describe the correction
                      <textarea
                        disabled={disabled}
                        maxLength={1000}
                        required
                        value={featureReviews.get(entry.id)?.note || ''}
                        onChange={(event) =>
                          onFeatureReview(entry.id, 'modify', event.target.value)
                        }
                      />
                    </label>
                  )}
                  {entry.candidateId && (
                    <p>
                      To change its geometry, edit candidate {entry.candidateId} in “Edit detected details”
                      before applying.
                    </p>
                  )}
                </>
              )}
            </div>
          ))}
          {inventory.length > 100 && (
            <p>The first 100 of {inventory.length} tracked features are shown. The full inventory remains in the analysis result.</p>
          )}
          {savedReviews.length > 0 && (
            <details>
              <summary>Saved feature decisions · {savedReviews.length}</summary>
              {savedReviews.map((entry) => (
                <p key={entry.id}>
                  {entry.subtype || entry.category} · {entry.reviewDecision}
                  {entry.reviewNote ? ` · ${entry.reviewNote}` : ''}
                </p>
              ))}
            </details>
          )}
          <p>
            Accepted, modified and rejected decisions are saved with the project when you apply. A decision records
            interpretation only; it does not invent or generate geometry. Deferred features remain unresolved.
          </p>
        </details>
      )}
      {analysis.result?.proposal && (
        <SourceTextReview
          proposal={analysis.result.proposal}
          dimensions={{ width: source.width, height: source.height }}
        />
      )}
      {rebuilding && (
        <p>
          Applying replaces this floor’s detected geometry with the reviewed reconstruction. Other floors and
          your roof choices are preserved. Undo is available.
        </p>
      )}
      {analysis.result?.proposal.understanding && (
        <details>
          <summary>Building understanding · {analysis.result.proposal.understanding.buildingType}</summary>
          <p>{analysis.result.proposal.understanding.circulation.join(' · ')}</p>
          <p>{analysis.result.proposal.understanding.conventions.join(' · ')}</p>
          {analysis.result.proposal.understanding.uncertainties.map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </details>
      )}
    </>
  )
}
