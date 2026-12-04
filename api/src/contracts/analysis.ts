import { architecturalRequirements } from './architectural-requirements'
import { roomCategory } from './room-categories'
import { windowConstructionSchema } from './opening-construction'
import { z } from 'zod'
import { sourceTextSchema, labelReadingsSchema } from './source-text'
import { calibration, fraction, id, imagePoint, point } from './primitives'
import { understandingSchema } from './understanding'
import { designSchema } from './design'
import { visionSchema } from './vision'
import { sourceAuditFinding } from './feature-inventory'
import { architecturalFeatures } from './architectural-feature-validation'
export { imagePoint }
export const regionSchema = z
  .object({
    x: fraction,
    y: fraction,
    width: z.number().positive().max(1),
    height: z.number().positive().max(1),
  })
  .strict()
  .refine((value) => value.x + value.width <= 1 && value.y + value.height <= 1, 'Region must fit the image')
export const analysisOptions = z
  .object({
    mode: z.enum(['structure', 'rooms', 'fixtures', 'furniture', 'full']).default('structure'),
    complex: z.boolean().default(false),
    region: regionSchema.optional(),
    purpose: z.enum(['interpret', 'enhance', 'rebuild']).optional(),
    architectureCompletion: z.boolean().optional(),
    engine: z.enum(['backend', 'hybrid']).optional(),
    strategy: z.enum(['direct', 'detailed']).optional(),
    designMode: z.enum(['faithful', 'creative']).optional(),
    styleReferenceAssetId: id.optional(),
    cloudConsent: z.literal(true),
  })
  .strict()
export const candidateSchema = z
  .object({
    id,
    kind: z.enum([
      'wall',
      'door',
      'window',
      'passage',
      'room',
      'column',
      'stair',
      'furniture',
      'void',
      'architectural-boundary',
      'unknown',
    ]),
    points: z.array(imagePoint).min(1).max(1024),
    curve: z
      .object({
        center: imagePoint,
        radius: z.number().positive().max(2),
        startAngle: z.number().finite(),
        endAngle: z.number().finite(),
      })
      .strict()
      .optional(),
    wallId: id.optional(),
    label: z.string().max(200).optional(),
    roomCategory: roomCategory.optional(),
    targetId: id.optional(),
    confirmedFields: z.array(id).max(100).optional(),
    action: z.literal('remove').optional(),
    thickness: z.number().positive().max(0.1).optional(),
    heightMetres: z.number().positive().max(100).optional(),
    furnitureType: z.string().max(80).optional(),
    furnitureRotation: z.number().finite().min(-360).max(360).optional(),
    furnitureVariant: z.string().max(80).optional(),
    origin: z.enum(['detected', 'inferred']).optional(),
    doorStyle: z.enum(['flush', 'panel', 'glazed', 'double', 'sectional']).optional(),
    hinge: z.enum(['left', 'right']).optional(),
    swing: z.enum(['in', 'out']).optional(),
    columnShape: z.enum(['rectangular', 'circular']).optional(),
    wallKind: z.enum(['exterior', 'interior', 'partition']).optional(),
    sillMetres: z.number().nonnegative().max(20).optional(),
    windowType: z.enum(['fixed', 'casement', 'sliding']).optional(),
    windowConstruction: windowConstructionSchema.optional(),
    doorLeafStyle: z.enum(['flush', 'panel', 'glazed']).optional(),
    targetLevelId: id.optional(),
    stairForm: z.enum(['straight', 'L', 'U']).optional(),
    reverse: z.boolean().optional(),
    treadCount: z.number().int().positive().max(500).optional(),
    confidence: fraction,
    evidence: z.string().min(1).max(2000),
    uncertainties: z.array(z.string().max(500)).max(20),
    needsReview: z.literal(true),
  })
  .strict()
export const intelligenceSchema = z
  .object({
    sourceText: sourceTextSchema.optional(),
    labelReadings: labelReadingsSchema.optional(),
    architecturalRequirements: architecturalRequirements.optional(),
    coordinatesVersion: z.literal(1),
    coordinateSystem: z.literal('normalized-image-top-left'),
    candidates: z.array(candidateSchema).max(2000),
    warnings: z.array(z.string().max(1000)).max(100),
    architecturalFeatures: architecturalFeatures.optional(),
    sourceFeatureInventory: architecturalFeatures.optional(),
    sourceAuditFindings: z.array(sourceAuditFinding).max(100).optional(),
    vision: visionSchema.optional(),
    understanding: understandingSchema.optional(),
    dispositions: z
      .array(
        z
          .object({
            candidateId: id,
            decision: z.enum(['confirm', 'reject', 'defer']),
            reason: z.string().min(1).max(1000),
          })
          .strict(),
      )
      .max(2000)
      .optional(),
    designs: z.array(designSchema).max(20).optional(),
  })
  .strict()
export const analysisRequest = z
  .object({
    sourceAssetId: id,
    sourceId: id,
    levelId: id,
    page: z.number().int().positive().optional(),
    calibration,
    alignment: point.optional(),
    options: analysisOptions,
    deterministicCandidates: z.array(candidateSchema).max(2000).default([]),
  })
  .strict()
export type Candidate = z.infer<typeof candidateSchema>
export type Intelligence = z.infer<typeof intelligenceSchema>
export type AnalysisInput = z.infer<typeof analysisRequest>
export const analysisJob = analysisRequest.extend({
  context: z
    .object({
      revision: z.number().int().nonnegative(),
      candidates: z.array(candidateSchema).max(2000),
      hashes: z.record(id, z.string().max(128)),
    })
    .strict()
    .optional(),
  document: z
    .object({ assetId: id, sha256: z.string().length(64), page: z.number().int().positive() })
    .strict()
    .optional(),
})
export type AnalysisJob = z.infer<typeof analysisJob>
