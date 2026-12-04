import { expect, test } from 'bun:test'
import { candidateSchema } from '../src/contracts/analysis'
import { planRequestContext } from '../src/modules/ai/plan-input'

test('Gemini receives typed line evidence, candidate coordinates and nearby spatial relations', () => {
  const candidates = [
    ['cv_wall_0', 'wall', 'Measured solid wall segment'],
    ['cv_dash_0', 'unknown', 'Four regularly spaced dashes'],
    ['cv_feature_0', 'unknown', 'Measured thin opening frame'],
    ['cv_detail_0', 'stair', 'Stair treads'],
  ].map(([id, kind, evidence]) =>
    candidateSchema.parse({
      id,
      kind,
      points: [
        { x: 0.4, y: 0.4 },
        { x: 0.5, y: 0.4 },
      ],
      confidence: 0.8,
      evidence,
      uncertainties: [],
      needsReview: true,
      ...(id === 'cv_detail_0' ? { treadCount: 8 } : {}),
    }),
  )
  const input = {
      bytes: new Uint8Array([1]),
      mime: 'image/png',
      width: 1000,
      height: 800,
      pass: 'source-architectural-interpretation',
      model: 'gemini-test',
      calibration: { metresPerPixel: 0.01, method: 'manual' },
      candidates,
    },
    context = planRequestContext(input, false, false),
    evidence = context.architecturalEvidence
  if (!evidence) throw new Error('Architectural evidence was not included')

  expect(evidence.dashedLines[0].id).toBe('cv_dash_0')
  expect(evidence.solidLines[0].id).toBe('cv_wall_0')
  expect(evidence.thinFeatures[0].id).toBe('cv_feature_0')
  expect(evidence.symbols[0]).toMatchObject({ id: 'cv_detail_0', treadCount: 8 })
  expect(evidence.relationships).toContainEqual(
    expect.objectContaining({ featureId: 'cv_dash_0', relatedFeatureId: 'cv_feature_0' }),
  )
  expect(evidence.dimensions).toEqual({ width: 1000, height: 800 })
  expect(context.calibration).toMatchObject({ metresPerPixel: 0.01 })
})
