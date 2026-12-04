import { z } from 'zod'
import { typology } from './architecture'
import { imagePoint } from './primitives'
const levelHeight = z
  .object({
    level: z.string().min(1).max(80),
    heightMetres: z.number().positive().max(12),
    origin: z.enum(['detected', 'inferred']),
    evidence: z.string().min(1).max(400),
  })
  .strict()
/** The roof the building's form implies, read before any design proposal. */
export const roofIntent = z
  .object({
    form: z.enum(['flat', 'gable', 'hip', 'mansard', 'gambrel', 'shed', 'pyramid', 'unknown']),
    ridge: z.enum(['long-axis', 'short-axis', 'cross', 'parallel-to-front', 'unknown']).optional(),
    pitchDegrees: z.number().min(5).max(60).optional(),
    origin: z.enum(['detected', 'inferred']),
    evidence: z.string().min(1).max(400),
  })
  .strict()
export const understandingSchema = z
  .object({
    buildingType: typology,
    footprint: z.array(imagePoint).max(1024),
    conventions: z.array(z.string().max(500)).max(20),
    circulation: z.array(z.string().max(500)).max(20),
    uncertainties: z.array(z.string().max(500)).max(20),
    /** How each open question in the source was read, and why that reading was chosen. */
    ambiguities: z
      .array(
        z
          .object({
            id: z.string().min(1).max(40),
            question: z.string().min(1).max(500),
            chosen: z.string().min(1).max(200),
            reason: z.string().min(1).max(500),
          })
          .strict(),
      )
      .max(50)
      .optional(),
    scale: z
      .object({
        a: imagePoint,
        b: imagePoint,
        knownMetres: z.number().positive().max(10000),
        origin: z.enum(['annotated', 'inferred']),
        evidence: z.string().min(1).max(1000),
      })
      .strict()
      .optional(),
    /** Storey heights, in metres, for the levels this drawing establishes. */
    levelHeights: z.array(levelHeight).max(20).optional(),
    roofIntent: roofIntent.optional(),
  })
  .strict()
