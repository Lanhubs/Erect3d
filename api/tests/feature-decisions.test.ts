import { expect, test } from 'bun:test'
import type { Project } from '../src/contracts/project'
import { persistProjectFeatureDecisions } from '../src/modules/plan-analysis/feature-reviews'

test('feature corrections preserve model provenance without becoming training labels', () => {
  const sourceId = 'source-1',
    levelId = 'level-1',
    feature = {
      id: 'feature-1',
      sourceId,
      category: 'stair',
      subtype: 'straight',
      sourceBounds: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
      levelId,
      relatedFeatureIds: [],
      confidence: 0.7,
      evidence: 'A stair symbol needs confirmation.',
      uncertaintyNotes: [],
      status: 'needs-review',
      generatedEntityIds: [],
    },
    project = {
      id: 'project',
      name: 'House',
      modified: 1,
      units: 'm',
      sources: [],
      buildings: [
        {
          id: 'building',
          name: 'House',
          levels: [
            {
              id: levelId,
              name: 'Ground',
              elevation: 0,
              slabThickness: 0.2,
              walls: [],
              doors: [],
              windows: [],
              rooms: [],
            },
          ],
        },
      ],
    } as Project
  const result = persistProjectFeatureDecisions(
    project,
    {
      featureInventory: [feature],
      provenance: { analysisId: 'analysis-1', model: 'gemini-2.5-pro', promptVersion: 50 },
    },
    [{ featureId: feature.id, decision: 'modify', note: 'Confirm the upper destination before connecting.' }],
  )
  expect(result.featureDecisions).toHaveLength(1)
  expect(result.featureDecisions![0]).toMatchObject({
    featureId: feature.id,
    decision: 'modify',
    analysisId: 'analysis-1',
    model: 'gemini-2.5-pro',
    promptVersion: 50,
    pipelineVersion: 2,
    verified: false,
  })
  expect(result.featureDecisions![0].reviewedAt).toBeGreaterThan(0)
})
