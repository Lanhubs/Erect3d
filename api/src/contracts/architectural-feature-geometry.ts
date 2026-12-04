import type { z } from 'zod'
import type { ArchitecturalFeature } from './architectural-feature'

function issue(
  context: z.RefinementCtx,
  index: number,
  path: (string | number)[],
  message: string,
) {
  context.addIssue({ code: 'custom', path: [index, ...path], message })
}

function contains(bounds: ArchitecturalFeature['sourceBounds'], point: { x: number; y: number }) {
  return (
    point.x >= bounds.x - 0.002 &&
    point.x <= bounds.x + bounds.width + 0.002 &&
    point.y >= bounds.y - 0.002 &&
    point.y <= bounds.y + bounds.height + 0.002
  )
}

function enclosesArea(points: { x: number; y: number }[]) {
  const distinct = new Set(points.map((point) => `${point.x}:${point.y}`)),
    area = Math.abs(
      points.reduce((sum, point, index) => {
        const next = points[(index + 1) % points.length]
        return sum + point.x * next.y - next.x * point.y
      }, 0),
    )
  return distinct.size >= 3 && area >= 1e-8
}

export function validateFeatureGeometry(features: ArchitecturalFeature[], context: z.RefinementCtx) {
  features.forEach((feature, index) => {
    for (const ids of [
      feature.sourceEvidenceIds,
      feature.representedCandidateIds,
      feature.representedSystemIds,
    ])
      if (new Set(ids).size !== ids.length)
        issue(context, index, [], 'Feature evidence and representation identifiers must be unique')

    if (feature.sourceCoordinates.some((point) => !contains(feature.sourceBounds, point)))
      issue(context, index, ['sourceBounds'], 'Source bounds must contain the feature coordinates')

    const linear = [
        'wall',
        'opening',
        'railing',
        'boundary',
        'circulation',
        'overhead-cover',
      ].includes(feature.category),
      area = [
        'room',
        'void',
        'deck',
        'patio',
        'balcony',
        'veranda',
        'stair',
      ].includes(feature.category)
    if (linear && feature.sourceCoordinates.length < 2)
      issue(context, index, ['sourceCoordinates'], 'Linear features need at least two source coordinates')
    if (area && !enclosesArea(feature.sourceCoordinates))
      issue(context, index, ['sourceCoordinates'], 'Architectural area geometry must enclose a usable area')

    if (
      feature.category === 'stair' &&
      !feature.stair.connectedLevels.length &&
      !feature.stair.connectionRequirements.length
    )
      issue(
        context,
        index,
        ['stair', 'connectionRequirements'],
        'Stairs without a source-established level connection need a review requirement',
      )

    if (feature.interpretationStatus !== 'confirmed' && !feature.uncertaintyNotes.length)
      issue(
        context,
        index,
        ['uncertaintyNotes'],
        'Inferred or ambiguous features require an uncertainty note',
      )
    if (
      ['missing', 'ambiguous'].includes(feature.modelCoverage) &&
      !feature.uncertaintyNotes.length
    )
      issue(
        context,
        index,
        ['uncertaintyNotes'],
        'Missing or ambiguous model coverage requires an uncertainty note',
      )
    if (
      feature.levelLabel === null &&
      feature.associatedSpaceFeatureId === null &&
      !feature.uncertaintyNotes.length
    )
      issue(
        context,
        index,
        ['levelLabel'],
        'Unassociated features require an uncertainty note',
      )
    if (
      feature.modelCoverage === 'represented' &&
      !feature.representedCandidateIds.length &&
      !feature.representedSystemIds.length
    )
      issue(
        context,
        index,
        ['representedCandidateIds'],
        'Represented features must identify their proposed geometry',
      )

    if (
      feature.category === 'stair' &&
      feature.stair.openingBoundary?.sourceCoordinates.some(
        (point) => !contains(feature.sourceBounds, point),
      )
    )
      issue(
        context,
        index,
        ['stair', 'openingBoundary'],
        'Stair opening boundary must be inside the stair source bounds',
      )

    if (
      (feature.category === 'deck' ||
        feature.category === 'patio' ||
        feature.category === 'balcony' ||
        feature.category === 'veranda') &&
      feature.outdoorSpace.boundaryGeometry?.some(
        (point) => !contains(feature.sourceBounds, point),
      )
    )
      issue(
        context,
        index,
        ['outdoorSpace', 'boundaryGeometry'],
        'Outdoor boundary must be inside the source bounds',
      )
  })
}
