import type { z } from 'zod'
import type { ArchitecturalFeature } from './architectural-feature'

const outdoorCategories = ['deck', 'patio', 'balcony', 'veranda']

function isOutdoorFeature(
  feature: ArchitecturalFeature,
): feature is Extract<ArchitecturalFeature, { category: 'deck' | 'patio' | 'balcony' | 'veranda' }> {
  return (
    feature.category === 'deck' ||
    feature.category === 'patio' ||
    feature.category === 'balcony' ||
    feature.category === 'veranda'
  )
}

function issue(context: z.RefinementCtx, index: number, path: (string | number)[], message: string) {
  context.addIssue({ code: 'custom', path: [index, ...path], message })
}

export function validateFeatureLinks(features: ArchitecturalFeature[], context: z.RefinementCtx) {
  const byId = new Map<string, ArchitecturalFeature>()
  features.forEach((feature, index) => {
    if (byId.has(feature.id))
      issue(context, index, ['id'], 'Architectural feature identifiers must be unique')
    else byId.set(feature.id, feature)
  })

  const knownIds = new Set(byId.keys())
  features.forEach((feature, index) => {
    const references = [
      feature.associatedSpaceFeatureId,
      ...feature.relationships.map((relation) => relation.featureId),
      ...(feature.category === 'overhead-cover'
        ? [feature.overhead.exteriorSpaceFeatureId, ...feature.overhead.supportingFeatureIds]
        : []),
      ...(isOutdoorFeature(feature)
        ? [
            ...feature.outdoorSpace.adjacentBuildingFeatureIds,
            ...feature.outdoorSpace.columnFeatureIds,
            ...feature.outdoorSpace.overheadProjectionFeatureIds,
            feature.outdoorSpace.canopyAssociationFeatureId,
          ]
        : []),
    ].filter((reference): reference is string => Boolean(reference))
    for (const reference of references)
      if (reference === feature.id || !knownIds.has(reference))
        issue(
          context,
          index,
          [],
          `Feature relationship points to an unknown architectural feature: ${reference}`,
        )

    if (
      feature.associatedSpaceFeatureId &&
      !['room', 'void', ...outdoorCategories].includes(
        byId.get(feature.associatedSpaceFeatureId)?.category || '',
      )
    )
      issue(
        context,
        index,
        ['associatedSpaceFeatureId'],
        'Associated space must reference a room, void or outdoor-space feature',
      )

    if (
      feature.category === 'overhead-cover' &&
      feature.overhead.exteriorSpaceFeatureId &&
      !outdoorCategories.includes(byId.get(feature.overhead.exteriorSpaceFeatureId)?.category || '')
    )
      issue(
        context,
        index,
        ['overhead', 'exteriorSpaceFeatureId'],
        'An overhead feature must associate with an outdoor-space feature',
      )

    if (isOutdoorFeature(feature)) {
      const outdoor = feature.outdoorSpace
      for (const id of outdoor.columnFeatureIds)
        if (byId.get(id)?.category !== 'column')
          issue(
            context,
            index,
            ['outdoorSpace', 'columnFeatureIds'],
            'Outdoor column references must identify column features',
          )
      for (const id of outdoor.adjacentBuildingFeatureIds)
        if (!['wall', 'boundary', 'other'].includes(byId.get(id)?.category || ''))
          issue(
            context,
            index,
            ['outdoorSpace', 'adjacentBuildingFeatureIds'],
            'Outdoor adjacency must reference a building wall or boundary',
          )
      for (const id of [
        ...outdoor.overheadProjectionFeatureIds,
        ...(outdoor.canopyAssociationFeatureId ? [outdoor.canopyAssociationFeatureId] : []),
      ])
        if (byId.get(id)?.category !== 'overhead-cover')
          issue(
            context,
            index,
            ['outdoorSpace'],
            'Outdoor overhead references must identify overhead-cover features',
          )
      if (
        (!outdoor.boundaryGeometry || outdoor.floorElevationMetres === null) &&
        !feature.uncertaintyNotes.length
      )
        issue(
          context,
          index,
          ['outdoorSpace'],
          'Unknown outdoor geometry or elevation requires an uncertainty note',
        )
    }

    if (feature.category === 'overhead-cover') {
      if (
        (feature.overhead.relativeFloor === 'unknown' ||
          feature.overhead.estimatedElevationMetres === null ||
          !feature.overhead.supportingFeatureIds.length) &&
        !feature.uncertaintyNotes.length
      )
        issue(
          context,
          index,
          ['overhead'],
          'Unknown overhead elevation or supports require an uncertainty note',
        )
      for (const id of feature.overhead.supportingFeatureIds)
        if (!['wall', 'column', 'other'].includes(byId.get(id)?.category || ''))
          issue(
            context,
            index,
            ['overhead', 'supportingFeatureIds'],
            'Overhead supports must reference a wall, column or structural feature',
          )
    }
  })
}
