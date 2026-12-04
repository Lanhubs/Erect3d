import { z } from 'zod'
import { fraction, id, imagePoint } from './primitives'

export const featureReviewDecision = z.enum(['confirm', 'modify', 'reject', 'defer'])
export const confidenceBand = z.enum(['high', 'medium', 'low'])
export const featureReview = z
  .object({
    featureId: id,
    decision: featureReviewDecision,
    note: z.string().trim().min(1).max(1000).optional(),
  })
  .strict()
  .refine((review) => review.decision !== 'modify' || Boolean(review.note), {
    message: 'A modification requires a description of the correction.',
  })

export const sourceAuditFinding = z
  .object({
    category: z.enum(['stair', 'outdoor-space', 'overhead-cover', 'circulation']),
    status: z.enum(['missing', 'ambiguous']),
    sourceBounds: z
      .object({
        x: fraction,
        y: fraction,
        width: fraction,
        height: fraction,
      })
      .strict()
      .refine(
        (bounds) =>
          bounds.x + bounds.width <= 1 &&
          bounds.y + bounds.height <= 1 &&
          (bounds.width > 0 || bounds.height > 0),
      ),
    relatedFeatureIds: z.array(id).max(100),
    evidence: z.string().min(1).max(1000),
  })
  .strict()

export const featureInventoryEntry = z
  .object({
    id,
    sourceId: id,
    buildingId: id.optional(),
    buildingName: z.string().trim().min(1).max(120).optional(),
    levelName: z.string().trim().min(1).max(120).optional(),
    category: z.enum([
      'wall',
      'room',
      'opening',
      'stair',
      'column',
      'fixture',
      'void',
      'architectural-boundary',
      'architectural-system',
      'source-label',
      'source-audit',
      'unclassified',
    ]),
    subtype: z.string().max(120).optional(),
    sourcePoints: z.array(imagePoint).max(1024).optional(),
    sourceBounds: z
      .object({ x: fraction, y: fraction, width: fraction, height: fraction })
      .strict()
      .optional(),
    estimatedDimensions: z
      .object({
        width: z.number().positive().optional(),
        depth: z.number().positive().optional(),
        height: z.number().positive().optional(),
      })
      .strict()
      .optional(),
    orientation: z.number().finite().optional(),
    levelId: id,
    relatedFeatureIds: z.array(id).max(100),
    confidence: fraction,
    confidenceBand: confidenceBand.optional(),
    evidence: z.string().min(1).max(2000),
    uncertaintyNotes: z.array(z.string().max(500)).max(20),
    status: z.enum([
      'detected',
      'classified',
      'validated',
      'generated',
      'rendered',
      'needs-review',
      'unsupported',
      'reviewed',
    ]),
    reviewDecision: featureReviewDecision.optional(),
    reviewNote: z.string().max(1000).optional(),
    modelCoverage: z.enum(['not-assessed', 'represented', 'missing', 'ambiguous']).optional(),
    candidateId: id.optional(),
    generatedEntityIds: z.array(id).max(100),
  })
  .strict()

export const featureInventory = z.array(featureInventoryEntry).max(3000)
export type FeatureInventoryEntry = z.infer<typeof featureInventoryEntry>
export type SourceAuditFinding = z.infer<typeof sourceAuditFinding>
export type FeatureReview = z.infer<typeof featureReview>

export function featureDecisionKey(entry: Pick<
  FeatureInventoryEntry,
  'id' | 'sourceId' | 'category' | 'subtype' | 'sourceBounds'
>) {
  const bounds = entry.sourceBounds
    ? [entry.sourceBounds.x, entry.sourceBounds.y, entry.sourceBounds.width, entry.sourceBounds.height]
        .map((value) => value.toFixed(3))
        .join(':')
    : entry.id
  return `${entry.sourceId}|${entry.category}|${(entry.subtype || '').trim().toLowerCase()}|${bounds}`
}
