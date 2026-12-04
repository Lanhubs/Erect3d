import type { ArchitecturalFeature } from '../contracts/architectural-feature'
import type { Project } from '../contracts/project'
import type { ModelQuality } from '../modules/plan-analysis/quality'
import { architecturalModelEntities, type ModelEntity } from './architectural-model-entities'
import { architecturalCompletenessIssue as issue } from './architectural-completeness-issue'
import { featureEntities, labelsMatch } from './architectural-completeness-matching'
import { architecturalContextRelationshipIssues } from './architectural-completeness-context'
import { architecturalRelationshipIssues } from './architectural-completeness-relations'

const epsilon = 1e-8

function entityBounds(points: NonNullable<ModelEntity['points']>) {
  if (!points.length) return undefined
  const xs = points.map((point) => point.x),
    ys = points.map((point) => point.y)
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  }
}

type EntityBounds = NonNullable<ReturnType<typeof entityBounds>>

function center(area: EntityBounds) {
  return { x: area.x + area.width / 2, y: area.y + area.height / 2 }
}

function inside(point: { x: number; y: number }, area: NonNullable<ArchitecturalFeature['sourceBounds']>) {
  return (
    point.x >= area.x - epsilon &&
    point.x <= area.x + area.width + epsilon &&
    point.y >= area.y - epsilon &&
    point.y <= area.y + area.height + epsilon
  )
}

export function validateArchitecturalCompleteness(input: {
  sourceFeatures: ArchitecturalFeature[]
  interpretedFeatures: ArchitecturalFeature[]
  project: Project
  levelId: string
  dimensions: { width: number; height: number }
}): ModelQuality['issues'] {
  const { sourceFeatures, interpretedFeatures, project, levelId, dimensions } = input,
    interpreted = new Map(interpretedFeatures.map((feature) => [feature.id, feature])),
    entities = architecturalModelEntities(project, levelId, dimensions),
    expectedByEntity = new Map<string, string[]>(),
    matches = new Map<string, ModelEntity[]>(),
    issues: ModelQuality['issues'] = []

  for (const source of sourceFeatures) {
    const feature = interpreted.get(source.id)
    if (!feature) {
      issues.push(
        issue(
          source,
          'MODEL_COMPLETENESS_UNRESOLVED',
          'The source feature has no final interpretation; preserve it for review.',
        ),
      )
      continue
    }
    if (source.interpretationStatus === 'ambiguous' || feature.interpretationStatus === 'ambiguous') {
      issues.push(
        issue(
          feature,
          'MODEL_COMPLETENESS_LOW_CONFIDENCE',
          `Low-confidence ${feature.subtype} is preserved for user clarification; no geometry was inferred.`,
        ),
      )
      continue
    }
    if (feature.modelCoverage !== 'represented') {
      issues.push(
        issue(
          feature,
          'MODEL_COMPLETENESS_NOT_GENERATED',
          `${feature.subtype} is expected from the source but its model coverage is ${feature.modelCoverage}.`,
        ),
      )
      continue
    }
    const generated = featureEntities(feature, project, entities)
    if (!generated.length) {
      issues.push(
        issue(
          feature,
          'MODEL_COMPLETENESS_ENTITY_MISSING',
          `No semantic ${feature.category} entity corresponds to ${feature.subtype}.`,
        ),
      )
      continue
    }
    matches.set(feature.id, generated)
    for (const entity of generated)
      expectedByEntity.set(entity.id, [...(expectedByEntity.get(entity.id) || []), feature.id])

    if (!feature.sourceBounds) {
      issues.push(
        issue(
          feature,
          'MODEL_COMPLETENESS_SPATIAL_UNVERIFIED',
          `The source bounds for ${feature.subtype} are unavailable; spatial correspondence could not be verified.`,
        ),
      )
      continue
    }
    for (const entity of generated) {
      const actual = entityBounds(entity.points || [])
      if (!actual) {
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_SPATIAL_UNVERIFIED',
            `The generated ${feature.subtype} has no calibrated source location.`,
          ),
        )
        continue
      }
      if (!inside(center(actual), feature.sourceBounds)) {
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_MISPLACED',
            `The generated ${feature.subtype} is outside its detected source region.`,
          ),
        )
        continue
      }
      if (feature.category === 'wall' && entity.points?.some((point) => !inside(point, feature.sourceBounds)))
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_WALL_GEOMETRY',
            `The generated wall for ${feature.subtype} does not match the detected source extent.`,
          ),
        )
      if (
        feature.category === 'room' &&
        entity.points?.length &&
        entity.points.some((point) => !inside(point, feature.sourceBounds))
      )
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_ROOM_BOUNDARY',
            `The generated boundary for ${feature.subtype} extends beyond its detected source bounds.`,
          ),
        )
      if (!labelsMatch(feature, entity))
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_ROOM_IDENTITY',
            `The generated room identity does not match the source label ${feature.subtype}.`,
          ),
        )
    }
  }

  for (const [entityId, featureIds] of expectedByEntity)
    if (featureIds.length > 1)
      for (const featureId of featureIds.slice(1)) {
        const feature = interpreted.get(featureId)!
        issues.push(
          issue(
            feature,
            'MODEL_COMPLETENESS_ENTITY_REUSED',
            `One generated entity is mapped to multiple source features (${entityId}).`,
          ),
        )
      }

  return [
    ...issues,
    ...architecturalRelationshipIssues(interpretedFeatures, matches),
    ...architecturalContextRelationshipIssues(interpretedFeatures, matches, project, levelId),
  ].slice(0, 100)
}
