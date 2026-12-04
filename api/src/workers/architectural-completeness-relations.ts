import type { ArchitecturalFeature } from '../contracts/architectural-feature'
import type { ModelQuality } from '../modules/plan-analysis/quality'
import type { ModelEntity } from './architectural-model-entities'
import { architecturalCompletenessIssue as issue } from './architectural-completeness-issue'
import {
  connected,
  contains,
  overheadAssociated,
  spatiallyAdjacent,
} from './architectural-completeness-spatial'

type Matches = Map<string, ModelEntity[]>

export function architecturalRelationshipIssues(
  features: ArchitecturalFeature[],
  matches: Matches,
): ModelQuality['issues'] {
  const issues: ModelQuality['issues'] = []
  for (const feature of features) {
    const featureMatches = matches.get(feature.id) || []
    for (const relationship of feature.relationships) {
      const related = matches.get(relationship.featureId) || []
      if (!related.length) continue
      if (relationship.relation === 'connected-to') {
        const isConnected = feature.category === 'wall' ? connected : spatiallyAdjacent
        if (!featureMatches.some((a) => related.some((b) => isConnected(a, b))))
          issues.push(
            issue(
              feature,
              feature.category === 'wall'
                ? 'MODEL_COMPLETENESS_WALL_CONNECTIVITY'
                : 'MODEL_COMPLETENESS_SPATIAL_RELATIONSHIP',
              `The generated ${feature.subtype} is not connected to its source-linked feature.`,
            ),
          )
      }
      if (relationship.relation === 'hosted-by' && feature.category === 'opening') {
        const hosts = new Set(related.map((entity) => entity.id))
        if (!featureMatches.some((entity) => entity.wallId && hosts.has(entity.wallId)))
          issues.push(
            issue(
              feature,
              'MODEL_COMPLETENESS_OPENING_HOST',
              `The generated ${feature.subtype} is not hosted by its source-linked wall.`,
            ),
          )
      } else if (relationship.relation === 'hosted-by')
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_RELATIONSHIP_UNVERIFIED',
            `The hosted-by relationship for ${feature.subtype} cannot be checked for this entity type.`,
          ),
        )
      if (
        relationship.relation === 'adjacent-to' &&
        !featureMatches.some((a) => related.some((b) => spatiallyAdjacent(a, b)))
      )
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_SPATIAL_RELATIONSHIP',
            `The generated ${feature.subtype} is not adjacent to its source-linked feature.`,
          ),
        )
      if (
        relationship.relation === 'contains' &&
        !featureMatches.some((a) =>
          related.some((b) => b.points?.length && b.points.every((point) => contains(a.points || [], point))),
        )
      )
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_SPATIAL_RELATIONSHIP',
            `The generated ${feature.subtype} does not contain its source-linked feature.`,
          ),
        )
      if (
        relationship.relation === 'contained-by' &&
        !featureMatches.some((a) =>
          related.some((b) => a.points?.length && a.points.every((point) => contains(b.points || [], point))),
        )
      )
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_SPATIAL_RELATIONSHIP',
            `The generated ${feature.subtype} is not contained by its source-linked feature.`,
          ),
        )
      if (relationship.relation === 'overhead-of') {
        if (!featureMatches.some((entity) => related.some((outdoor) => overheadAssociated(entity, outdoor))))
          issues.push(
            issue(
              feature,
              'MODEL_COMPLETENESS_ROOF_ASSOCIATION',
              'The generated overhead structure is not associated with its source-linked outdoor space.',
            ),
          )
      }
      if (relationship.relation === 'supports' || relationship.relation === 'supported-by') {
        if (!featureMatches.some((a) => related.some((b) => spatiallyAdjacent(a, b))))
          issues.push(
            issue(
              feature,
              'MODEL_COMPLETENESS_SPATIAL_RELATIONSHIP',
              `The generated ${feature.subtype} is not spatially associated with its supporting feature.`,
            ),
          )
      }
      if (relationship.relation === 'associated-with') {
        const relatedIds = new Set(related.flatMap((entity) => [entity.id, entity.sourceCandidateId || '']))
        if (!featureMatches.some((entity) => entity.relatedFeatureIds?.some((id) => relatedIds.has(id))))
          issues.push(
            issue(
              feature,
              'MODEL_COMPLETENESS_SPATIAL_RELATIONSHIP',
              `The generated ${feature.subtype} has no semantic association with its source-linked feature.`,
            ),
          )
      }
      if (relationship.relation === 'aligned-with')
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_RELATIONSHIP_UNVERIFIED',
            `The alignment relationship for ${feature.subtype} cannot be verified without a calibrated orientation comparison.`,
          ),
        )
    }
  }
  return issues
}
