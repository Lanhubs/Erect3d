import type { z } from 'zod'
import type { ArchitecturalFeature } from './architectural-feature'

function issue(
  context: z.RefinementCtx,
  index: number,
  message: string,
) {
  context.addIssue({ code: 'custom', path: [index, 'relationships'], message })
}

function containsBounds(parent: ArchitecturalFeature, child: ArchitecturalFeature) {
  return (
    parent.sourceBounds.x <= child.sourceBounds.x + 0.002 &&
    parent.sourceBounds.y <= child.sourceBounds.y + 0.002 &&
    parent.sourceBounds.x + parent.sourceBounds.width >=
      child.sourceBounds.x + child.sourceBounds.width - 0.002 &&
    parent.sourceBounds.y + parent.sourceBounds.height >=
      child.sourceBounds.y + child.sourceBounds.height - 0.002
  )
}

export function validateFeatureRelationships(
  features: ArchitecturalFeature[],
  context: z.RefinementCtx,
) {
  const byId = new Map(features.map((feature) => [feature.id, feature]))
  features.forEach((feature, index) => {
    for (const relation of feature.relationships) {
      const target = byId.get(relation.featureId)
      if (!target) continue

      if (
        relation.relation === 'hosted-by' &&
        (feature.category !== 'opening' || target.category !== 'wall')
      )
        issue(context, index, 'Hosted openings must reference a wall feature')
      if (
        relation.relation === 'overhead-of' &&
        (feature.category !== 'overhead-cover' ||
          !['deck', 'patio', 'balcony', 'veranda'].includes(target.category))
      )
        issue(
          context,
          index,
          'Overhead relationships must connect a cover to an outdoor-space feature',
        )
      if (relation.relation === 'contains' && !containsBounds(feature, target))
        issue(context, index, 'A contains relationship must agree with the source bounds')
      if (relation.relation === 'contained-by' && !containsBounds(target, feature))
        issue(context, index, 'A contained-by relationship must agree with the source bounds')
    }
  })
}
