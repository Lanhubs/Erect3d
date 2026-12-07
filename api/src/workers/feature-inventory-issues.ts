import type { FeatureInventoryEntry } from '../contracts/feature-inventory'
import type { ModelQuality } from '../modules/plan-analysis/quality'
import { spatiallyRelated } from './feature-spatial'

export function featureInventoryIssues(entries: FeatureInventoryEntry[]): ModelQuality['issues'] {
  const unresolved = entries
    .filter(
      (entry) =>
        entry.modelCoverage === 'missing' ||
        entry.modelCoverage === 'ambiguous' ||
        (entry.status === 'needs-review' &&
          (entry.category === 'stair' ||
            entry.category === 'architectural-boundary' ||
            entry.category === 'architectural-system' ||
            entry.category === 'source-audit')),
    )
    .slice(0, 100)
    .map((entry) => ({
      code: 'ARCHITECTURAL_FEATURE_UNRESOLVED',
      severity: 'warning' as const,
      candidateId: entry.candidateId || entry.id,
      sourceRegion: entry.sourceBounds,
      message:
        entry.modelCoverage === 'missing' || entry.modelCoverage === 'ambiguous'
          ? `Review the interpreted ${entry.subtype || entry.category} at its source location. The independent interpretation marked its model coverage ${entry.modelCoverage}.`
          : `Review the detected ${entry.subtype || entry.category} at its source location. It has no matching classified and generated model element.`,
    }))
  const outdoorLabels = entries.filter(
    (entry) =>
      entry.category === 'source-label' &&
      /\b(deck|patio|balcony|terrace|porch|veranda)\b/i.test(entry.subtype || ''),
  )
  const overheadSystems = entries.filter(
    (entry) =>
      entry.category === 'architectural-system' &&
      entry.status === 'generated' &&
      ['canopy', 'pergola', 'veranda'].includes(entry.subtype || ''),
  )
  const uncoveredReviews = outdoorLabels
    .filter(
      (label) =>
        !overheadSystems.some(
          (system) =>
            system.relatedFeatureIds.some((id) => label.relatedFeatureIds.includes(id)) ||
            spatiallyRelated(system.sourceBounds, label.sourceBounds),
        ),
    )
    .map((entry) => ({
      code: 'ARCHITECTURAL_FEATURE_UNRESOLVED',
      severity: 'warning' as const,
      candidateId: entry.candidateId || entry.id,
      sourceRegion: entry.sourceBounds,
      message: `Confirm whether the ${entry.subtype} is covered or uncovered. No source-associated canopy or overhead system was generated, so no covering dimensions were invented.`,
    }))
  return [...unresolved, ...uncoveredReviews].slice(0, 100)
}
