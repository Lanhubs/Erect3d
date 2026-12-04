import { z } from 'zod'
import { candidateSchema } from '../../contracts/analysis'
import { id, revision } from '../../contracts/primitives'
import { featureReview } from '../../contracts/feature-inventory'

/** The review a client sends: the candidates it chose, the corrections it made and the batch. */
export const review = z
  .object({
    operationId: id,
    baseRevision: revision,
    candidateIds: z.array(id).max(1000),
    edits: z.array(candidateSchema).max(1000).default([]),
    allowConfirmedIds: z.array(id).max(1000).default([]),
    featureReviews: z.array(featureReview).max(300).default([]),
    designIds: z.array(id).max(20).default([]),
    replaceLevel: z.boolean().default(false),
  })
  .strict()
