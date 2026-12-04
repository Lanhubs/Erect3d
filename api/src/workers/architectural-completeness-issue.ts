import type { ArchitecturalFeature } from '../contracts/architectural-feature'
import type { ModelQuality } from '../modules/plan-analysis/quality'

export function architecturalCompletenessIssue(
  feature: ArchitecturalFeature,
  code: string,
  message: string,
): ModelQuality['issues'][number] {
  return {
    code,
    severity: 'warning',
    candidateId: feature.representedCandidateIds[0] || feature.id,
    sourceRegion: feature.sourceBounds,
    message,
  }
}
