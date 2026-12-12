import { featureDecisionKey, featureInventory, type FeatureReview } from '../../contracts/feature-inventory'
import type { Project } from '../../contracts/project'
import { ApiError } from '../../security/errors'
import { RECONSTRUCTION_PIPELINE_VERSION } from './pipeline-version'

export function persistFeatureReviews(
  result: Record<string, unknown>,
  reviews: FeatureReview[],
): Record<string, unknown> {
  if (!reviews.length) return result
  const inventory = featureInventory.parse(result.featureInventory || []),
    byId = new Map(inventory.map((entry) => [entry.id, entry]))
  if (new Set(reviews.map((item) => item.featureId)).size !== reviews.length)
    throw new ApiError(422, 'DUPLICATE_FEATURE_REVIEW', 'Review each detected feature once')
  for (const review of reviews) {
    const entry = byId.get(review.featureId)
    if (!entry || !['needs-review', 'detected'].includes(entry.status))
      throw new ApiError(422, 'INVALID_FEATURE_REVIEW', 'Feature is not awaiting review')
    byId.set(review.featureId, {
      ...entry,
      reviewDecision: review.decision,
      ...(review.note ? { reviewNote: review.note } : {}),
      ...(review.decision === 'confirm' || review.decision === 'modify'
        ? { status: 'reviewed' as const }
        : review.decision === 'reject'
          ? { status: 'unsupported' as const }
          : {}),
    })
  }
  return { ...result, featureInventory: inventory.map((entry) => byId.get(entry.id) || entry) }
}

export function persistProjectFeatureDecisions(
  project: Project,
  result: Record<string, unknown>,
  reviews: FeatureReview[],
): Project {
  const resolved: (FeatureReview & { decision: Exclude<FeatureReview['decision'], 'defer'> })[] =
    reviews.filter(
      (review): review is FeatureReview & { decision: Exclude<FeatureReview['decision'], 'defer'> } =>
        review.decision !== 'defer',
    )
  if (!resolved.length) return project
  const inventory = featureInventory.parse(result.featureInventory || [])
  const entries = new Map(inventory.map((entry) => [entry.id, entry]))
  const existing = new Map((project.featureDecisions || []).map((decision) => [decision.key, decision]))
  const provenance = (result.provenance || {}) as {
    analysisId?: string
    model?: string
    promptVersion?: number
  }
  for (const review of resolved) {
    const entry = entries.get(review.featureId)
    if (!entry || !['needs-review', 'detected'].includes(entry.status))
      throw new ApiError(422, 'INVALID_FEATURE_REVIEW', 'Feature is not awaiting review')
    const key = featureDecisionKey(entry)
    existing.set(key, {
      key,
      sourceId: entry.sourceId,
      featureId: entry.id,
      category: entry.category,
      ...(entry.subtype ? { subtype: entry.subtype } : {}),
      ...(entry.sourceBounds ? { sourceBounds: entry.sourceBounds } : {}),
      decision: review.decision,
      ...(review.note ? { note: review.note } : {}),
      ...(provenance.analysisId ? { analysisId: provenance.analysisId } : {}),
      ...(provenance.model ? { model: provenance.model } : {}),
      ...(provenance.promptVersion !== undefined ? { promptVersion: provenance.promptVersion } : {}),
      pipelineVersion: RECONSTRUCTION_PIPELINE_VERSION,
      reviewedAt: Date.now(),
      // A user correction is review evidence, not an automatic training label.
      verified: false,
    })
  }
  return { ...project, featureDecisions: [...existing.values()] }
}
