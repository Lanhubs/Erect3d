import type { AnalysisFidelity } from './proposalReviewModel'

/** Independent source-to-model coverage; the server never grades its own interpretation. */
export function FidelityReport({ fidelity }: { fidelity: AnalysisFidelity }) {
  return (
    <details>
      <summary>
        Source fidelity · {Math.round(fidelity.wallCandidateRecall * 100)}% of source walls matched
      </summary>
      <p>
        {fidelity.matchedWallCandidates} of {fidelity.sourceWallCandidates} source walls matched ·{' '}
        {fidelity.compiledWallSegments} compiled segments ·{' '}
        {Math.round(fidelity.wallSegmentPrecision * 100)}% segment precision
      </p>
      <p>
        {fidelity.roomCount} rooms · {fidelity.slabCount} floor slabs · {fidelity.furnitureCount} furniture
        items
      </p>
      {fidelity.missingWallIds.length > 0 && (
        <p>Not represented: {fidelity.missingWallIds.join(', ')}</p>
      )}
      {fidelity.unmatchedCompiledWalls > 0 && (
        <p>
          {fidelity.unmatchedCompiledWalls} compiled wall segments have no source candidate and need review.
        </p>
      )}
      {fidelity.duplicateWallCandidates > 0 && (
        <p>
          {fidelity.duplicateWallCandidates} duplicate source wall traces were merged before compilation.
        </p>
      )}
      {fidelity.openingHostIssues.length > 0 && (
        <p>Opening host problems: {fidelity.openingHostIssues.join(' · ')}</p>
      )}
    </details>
  )
}
