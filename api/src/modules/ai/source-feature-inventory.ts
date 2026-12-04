import type { ArchitecturalFeature } from '../../contracts/architectural-feature'
import { ProviderFailure } from './provider'

export function compactSourceFeatureInventory(features?: ArchitecturalFeature[]) {
  return features?.map((feature) => ({
    id: feature.id,
    category: feature.category,
    subtype: feature.subtype,
    sourceCoordinates: feature.sourceCoordinates,
    sourceBounds: feature.sourceBounds,
    estimatedDimensions: feature.estimatedDimensions,
    orientationDegrees: feature.orientationDegrees,
    associatedSpaceFeatureId: feature.associatedSpaceFeatureId,
    levelLabel: feature.levelLabel,
    sourceEvidenceIds: feature.sourceEvidenceIds,
    relationships: feature.relationships,
    interpretationStatus: feature.interpretationStatus,
    evidence: feature.evidence,
    uncertaintyNotes: feature.uncertaintyNotes,
    confidenceBand:
      feature.interpretationStatus === 'confirmed'
        ? 'high'
        : feature.interpretationStatus === 'inferred'
          ? 'medium'
          : 'low',
    ...(feature.category === 'stair' ? { stair: feature.stair } : {}),
    ...(feature.category === 'overhead-cover' ? { overhead: feature.overhead } : {}),
    ...(feature.category === 'deck' ||
    feature.category === 'patio' ||
    feature.category === 'balcony' ||
    feature.category === 'veranda'
      ? { outdoorSpace: feature.outdoorSpace }
      : {}),
    generationStatus: feature.interpretationStatus === 'ambiguous' ? 'needs-review' : 'classified',
  }))
}

export function assertPreGenerationInventory(features: ArchitecturalFeature[]) {
  const invalid = features.find(
    (feature) =>
      feature.modelCoverage !== 'not-assessed' ||
      feature.representedCandidateIds.length > 0 ||
      feature.representedSystemIds.length > 0,
  )
  if (invalid)
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, [
      `${invalid.id}: source inventory must precede and remain independent of model generation`,
    ])
}

export function assertInventoryCoverage(
  inventory: ArchitecturalFeature[],
  interpreted: ArchitecturalFeature[],
) {
  const interpretedIds = new Set(interpreted.map((feature) => feature.id)),
    missing = inventory.filter((feature) => !interpretedIds.has(feature.id)).map((feature) => feature.id),
    unassessed = interpreted.find((feature) => feature.modelCoverage === 'not-assessed')
  if (unassessed)
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, [
      `${unassessed.id}: final model coverage must be assessed after generation`,
    ])
  if (missing.length)
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, [
      `architecturalFeatures: omitted source inventory features ${missing.slice(0, 20).join(', ')}`,
    ])
}
