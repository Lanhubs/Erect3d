import { z } from 'zod'
import { architecturalFeature, type ArchitecturalFeature } from './architectural-feature'
import { validateFeatureGeometry } from './architectural-feature-geometry'
import { validateFeatureLinks } from './architectural-feature-links'
import { validateFeatureRelationships } from './architectural-feature-relationships'

export const architecturalFeatures = z
  .array(architecturalFeature)
  .max(500)
  .superRefine((features, context) => {
    validateFeatureGeometry(features, context)
    validateFeatureLinks(features, context)
    validateFeatureRelationships(features, context)
  })

export type { ArchitecturalFeature }
