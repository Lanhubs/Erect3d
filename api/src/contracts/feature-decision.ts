import { z } from 'zod'
import { featureReviewDecision } from './feature-inventory'
import { id } from './primitives'

/**
 * A reviewed source correction keeps model provenance so later pipeline changes
 * can be compared against the interpretation that produced it. It is review
 * evidence, not an automatically verified training label.
 */
export const featureDecision = z
  .object({
    key: z.string().min(1).max(512),
    sourceId: id,
    featureId: id,
    category: z.string().min(1).max(80),
    subtype: z.string().max(120).optional(),
    sourceBounds: z
      .object({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
        width: z.number().min(0).max(1),
        height: z.number().min(0).max(1),
      })
      .strict()
      .optional(),
    decision: featureReviewDecision.exclude(['defer']),
    note: z.string().trim().min(1).max(1000).optional(),
    analysisId: id.optional(),
    model: z.string().max(160).optional(),
    promptVersion: z.number().int().nonnegative().optional(),
    pipelineVersion: z.number().int().nonnegative().optional(),
    reviewedAt: z.number().finite().nonnegative().optional(),
    verified: z.boolean().optional(),
  })
  .strict()
  .refine((decision) => decision.decision !== 'modify' || Boolean(decision.note))

export const projectFeatureDecisions = z.array(featureDecision).max(3000)
