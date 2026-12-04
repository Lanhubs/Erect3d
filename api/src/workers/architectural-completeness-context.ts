import type { ArchitecturalFeature } from '../contracts/architectural-feature'
import type { Project } from '../contracts/project'
import type { ModelQuality } from '../modules/plan-analysis/quality'
import type { ModelEntity } from './architectural-model-entities'
import { architecturalCompletenessIssue as issue } from './architectural-completeness-issue'
import { overheadAssociated } from './architectural-completeness-spatial'

type Matches = Map<string, ModelEntity[]>

export function architecturalContextRelationshipIssues(
  features: ArchitecturalFeature[],
  matches: Matches,
  project: Project,
  levelId: string,
) {
  const issues: ModelQuality['issues'] = []
  for (const feature of features) {
    const featureMatches = matches.get(feature.id) || []
    for (const relationship of feature.relationships)
      if (relationship.relation === 'under') {
        const related = matches.get(relationship.featureId) || []
        if (!related.length) continue
        const overhead = feature.category === 'overhead-cover' ? featureMatches : related,
          outdoor = feature.category === 'overhead-cover' ? related : featureMatches
        if (!overhead.some((a) => outdoor.some((b) => overheadAssociated(a, b))))
          issues.push(
            issue(
              feature,
              'MODEL_COMPLETENESS_SPATIAL_RELATIONSHIP',
              `The vertical under-relationship for ${feature.subtype} could not be verified from model geometry.`,
            ),
          )
      }
    if (feature.category === 'stair')
      for (const connection of feature.stair.connectedLevels.filter((item) => item.status !== 'ambiguous')) {
        const building = project.buildings.find((item) => item.levels.some((level) => level.id === levelId)),
          from = building?.levels.find(
            (level) =>
              level.name.trim().toLocaleLowerCase() === connection.fromLevel?.trim().toLocaleLowerCase(),
          ),
          to = building?.levels.find(
            (level) =>
              level.name.trim().toLocaleLowerCase() === connection.toLevel?.trim().toLocaleLowerCase(),
          )
        if (
          !from ||
          !to ||
          !featureMatches.some((entity) => entity.fromLevelId === from.id && entity.toLevelId === to.id)
        )
          issues.push(
            issue(
              feature,
              'MODEL_COMPLETENESS_VERTICAL_RELATIONSHIP',
              `The ${connection.status} stair connection from ${connection.fromLevel || 'an unknown level'} to ${connection.toLevel || 'an unknown level'} is not represented by matching model levels.`,
            ),
          )
      }
    if (
      (feature.category === 'deck' ||
        feature.category === 'patio' ||
        feature.category === 'balcony' ||
        feature.category === 'veranda') &&
      feature.outdoorSpace.overheadProjectionFeatureIds.length
    ) {
      const relatedIds = new Set([feature.id, ...feature.representedCandidateIds]),
        outdoorEntities = matches.get(feature.id) || []
      for (const overheadId of feature.outdoorSpace.overheadProjectionFeatureIds) {
        const overhead = matches.get(overheadId) || []
        if (
          overhead.length &&
          !overhead.some((entity) =>
            outdoorEntities.some(
              (outdoor) =>
                entity.relatedFeatureIds?.some((id) => relatedIds.has(id)) ||
                overheadAssociated(entity, outdoor),
            ),
          )
        )
          issues.push(
            issue(
              feature,
              'MODEL_COMPLETENESS_ROOF_ASSOCIATION',
              `The generated overhead feature is not associated with the detected ${feature.subtype}.`,
            ),
          )
      }
    }
  }
  return issues
}
