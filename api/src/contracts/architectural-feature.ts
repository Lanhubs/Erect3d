import { z } from 'zod'
import { fraction, id, imagePoint } from './primitives'

const sourceBounds = z
  .object({ x: fraction, y: fraction, width: fraction, height: fraction })
  .strict()
  .refine(
    (bounds) =>
      bounds.x + bounds.width <= 1 &&
      bounds.y + bounds.height <= 1 &&
      (bounds.width > 0 || bounds.height > 0),
    'Source bounds must fit the image and have nonzero area',
  )

const dimensions = z
  .object({
    widthMetres: z.number().positive().max(2000).nullable(),
    depthMetres: z.number().positive().max(2000).nullable(),
    heightMetres: z.number().positive().max(2000).nullable(),
  })
  .strict()

const polygonCoordinates = z
  .array(imagePoint)
  .min(3)
  .max(128)
  .superRefine((points, context) => {
    const distinct = new Set(points.map((point) => `${point.x}:${point.y}`)),
      area = Math.abs(
        points.reduce((sum, point, index) => {
          const next = points[(index + 1) % points.length]
          return sum + point.x * next.y - next.x * point.y
        }, 0),
      )
    if (distinct.size < 3 || area < 1e-8)
      context.addIssue({ code: 'custom', message: 'Boundary coordinates must enclose a usable area' })
  })

const relationship = z
  .object({
    featureId: id,
    relation: z.enum([
      'adjacent-to',
      'contains',
      'contained-by',
      'connected-to',
      'supports',
      'supported-by',
      'overhead-of',
      'under',
      'hosted-by',
      'aligned-with',
      'associated-with',
    ]),
    evidence: z.string().min(1).max(500),
  })
  .strict()

const common = {
  id,
  subtype: z.string().trim().min(1).max(120),
  sourceCoordinates: z.array(imagePoint).min(1).max(256),
  sourceBounds,
  estimatedDimensions: dimensions,
  orientationDegrees: z.number().finite().min(-360).max(360).nullable(),
  associatedSpaceFeatureId: id.nullable(),
  levelLabel: z.string().trim().min(1).max(80).nullable(),
  sourceEvidenceIds: z.array(id).max(100),
  representedCandidateIds: z.array(id).max(100),
  representedSystemIds: z.array(id).max(100),
  relationships: z.array(relationship).max(100),
  confidence: fraction,
  interpretationStatus: z.enum(['confirmed', 'inferred', 'ambiguous']),
  modelCoverage: z.enum(['not-assessed', 'represented', 'missing', 'ambiguous']),
  evidence: z.string().trim().min(1).max(1000),
  uncertaintyNotes: z.array(z.string().trim().min(1).max(500)).max(20),
}

const generalFeature = z
  .object({
    ...common,
    category: z.enum([
      'wall',
      'opening',
      'room',
      'landing',
      'stair-opening',
      'column',
      'railing',
      'boundary',
      'circulation',
      'void',
      'fixture',
      'other',
    ]),
  })
  .strict()

const landing = z
  .object({
    sourceCoordinates: polygonCoordinates.max(64),
    sourceBounds,
  })
  .strict()

const stairFeature = z
  .object({
    ...common,
    category: z.literal('stair'),
    stair: z
      .object({
        classification: z.enum(['straight', 'L', 'U', 'spiral', 'switchback', 'other', 'unknown']),
        direction: z.enum(['ascending', 'descending', 'both', 'unknown']),
        treadCount: z.number().int().positive().max(500).nullable(),
        estimatedWidthMetres: z.number().positive().max(200).nullable(),
        landingPositions: z.array(landing).max(20),
        openingBoundary: landing.nullable(),
        connectedLevels: z
          .array(
            z
              .object({
                fromLevel: z.string().trim().min(1).max(80).nullable(),
                toLevel: z.string().trim().min(1).max(80).nullable(),
                status: z.enum(['confirmed', 'inferred', 'ambiguous']),
                evidence: z.string().trim().min(1).max(500),
              })
              .strict()
              .refine((connection) => connection.fromLevel || connection.toLevel),
          )
          .max(10),
        connectionRequirements: z.array(z.string().trim().min(1).max(500)).max(20),
      })
      .strict(),
  })
  .strict()

const overheadFeature = z
  .object({
    ...common,
    category: z.literal('overhead-cover'),
    overhead: z
      .object({
        relativeFloor: z.enum(['above', 'at', 'below', 'unknown']),
        estimatedElevationMetres: z.number().finite().min(-20).max(200).nullable(),
        supportingFeatureIds: z.array(id).max(100),
        exteriorSpaceFeatureId: id.nullable(),
      })
      .strict(),
  })
  .strict()

const outdoorFeature = z
  .object({
    ...common,
    category: z.enum(['deck', 'patio', 'balcony', 'veranda']),
    outdoorSpace: z
      .object({
        boundaryGeometry: polygonCoordinates.nullable(),
        floorElevationMetres: z.number().finite().min(-20).max(200).nullable(),
        adjacentBuildingFeatureIds: z.array(id).max(100),
        boundaryIndications: z
          .array(z.enum(['wall', 'railing', 'curb', 'step', 'line', 'column', 'none', 'unclear']))
          .max(20),
        columnFeatureIds: z.array(id).max(100),
        overheadProjectionFeatureIds: z.array(id).max(100),
        canopyAssociationFeatureId: id.nullable(),
      })
      .strict(),
  })
  .strict()

export const architecturalFeature = z.discriminatedUnion('category', [
  generalFeature,
  stairFeature,
  overheadFeature,
  outdoorFeature,
])

export type ArchitecturalFeature = z.infer<typeof architecturalFeature>
