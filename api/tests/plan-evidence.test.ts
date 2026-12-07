import { expect, test } from 'bun:test'
import { candidateSchema } from '../src/contracts/analysis'
import { ProviderFailure } from '../src/modules/ai/provider'
import { mergeVectorCandidates } from '../src/workers/plan-evidence'

const candidate = (id: string) =>
  candidateSchema.parse({
    id,
    kind: 'wall',
    points: [
      { x: 0.1, y: 0.1 },
      { x: 0.2, y: 0.2 },
    ],
    confidence: 1,
    evidence: 'Source geometry',
    uncertainties: [],
    needsReview: true,
  })

test('vector source geometry is reserved in the evidence budget without silent overflow', () => {
  expect(
    mergeVectorCandidates([candidate('measured-1'), candidate('measured-2')], [candidate('vector')], 2).map(
      (item) => item.id,
    ),
  ).toEqual(['measured-1', 'vector'])
  try {
    mergeVectorCandidates([], [candidate('vector-1'), candidate('vector-2')], 1)
    throw new Error('Expected vector candidate overflow to be rejected')
  } catch (error) {
    if (!(error instanceof ProviderFailure)) throw error
    expect(error.code).toBe('AI_TOO_MANY_CANDIDATES')
  }
})
