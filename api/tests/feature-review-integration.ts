import { expect } from 'bun:test'
import type { Account, harness } from './helpers'
import { request } from './helpers'
import { loadDocument } from '../src/modules/projects/documents'

export async function reviewFeatureLifecycle(input: {
  db: ReturnType<typeof harness>['db']
  app: ReturnType<typeof harness>['app']
  owner: Account
  analysisId: string
  sourceId: string
  levelId: string
}) {
  const { db, app, owner, analysisId, sourceId, levelId } = input,
    [analysisRow] = await db`SELECT project_id,result FROM analyses WHERE id=${analysisId}`,
    feature = {
      id: 'audit-0',
      sourceId,
      category: 'source-audit',
      subtype: 'stair',
      sourceBounds: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
      levelId,
      relatedFeatureIds: [],
      confidence: 1,
      evidence: 'A stair symbol needs confirmation.',
      uncertaintyNotes: ['Independent audit marked this as missing.'],
      status: 'needs-review',
      generatedEntityIds: [],
    },
    overheadFeature = {
      ...feature,
      id: 'audit-overhead',
      subtype: 'overhead-cover',
      sourceBounds: { x: 0.5, y: 0.2, width: 0.2, height: 0.1 },
      evidence: 'A projected line may indicate a cover above the exterior space.',
    }
  await db`UPDATE analyses SET result=${{ ...analysisRow.result, featureInventory: [feature, overheadFeature] }}::jsonb WHERE id=${analysisId}`
  const review = { operationId: crypto.randomUUID(), baseRevision: 0, candidateIds: ['wall-evidence'] },
    featureReviews = [
      { featureId: feature.id, decision: 'confirm' },
      {
        featureId: overheadFeature.id,
        decision: 'modify',
        note: 'Keep it unresolved until its extent is reviewed.',
      },
    ]
  const preview = await request(app, owner, `/analysis/${analysisId}/preview`, 'POST', {
    ...review,
    featureReviews,
  })
  expect(preview.status).toBe(200)
  const [previewedAnalysis] = await db`SELECT result FROM analyses WHERE id=${analysisId}`
  expect(previewedAnalysis.result.featureInventory[0].status).toBe('needs-review')
  expect(previewedAnalysis.result.featureInventory[1].status).toBe('needs-review')
  const accepted = await request(app, owner, `/analysis/${analysisId}/accept`, 'POST', {
    ...review,
    featureReviews,
  })
  expect(accepted.status).toBe(200)
  const [reviewedAnalysis] = await db`SELECT result FROM analyses WHERE id=${analysisId}`
  expect(reviewedAnalysis.result.featureInventory[0]).toMatchObject({
    status: 'reviewed',
    reviewDecision: 'confirm',
  })
  expect(reviewedAnalysis.result.featureInventory[1]).toMatchObject({
    status: 'reviewed',
    reviewDecision: 'modify',
    reviewNote: 'Keep it unresolved until its extent is reviewed.',
  })
  const project = await loadDocument(db, analysisRow.project_id)
  expect(project.document.featureDecisions).toMatchObject([
    { sourceId, featureId: feature.id, decision: 'confirm' },
    {
      sourceId,
      featureId: overheadFeature.id,
      decision: 'modify',
      note: 'Keep it unresolved until its extent is reviewed.',
    },
  ])
  expect(
    (await request(app, owner, `/analysis/${analysisId}/accept`, 'POST', { ...review, featureReviews }))
      .status,
  ).toBe(200)
}
