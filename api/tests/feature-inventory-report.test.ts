import { expect, test } from 'bun:test'
import type { AnalysisInput } from '../src/contracts/analysis'
import { featureInventory, featureReview } from '../src/contracts/feature-inventory'
import { projectSchema } from '../src/contracts/project'
import { architecturalFeatures } from '../src/contracts/architectural-feature-validation'
import type { ModelQuality } from '../src/modules/plan-analysis/quality'
import { buildFeatureInventoryReport } from '../src/workers/feature-inventory-report'
import {
  persistFeatureReviews,
  persistProjectFeatureDecisions,
} from '../src/modules/plan-analysis/feature-reviews'
import { interpretation } from './architectural-feature-fixtures'
import { boundary, proposal } from './feature-inventory-fixtures'
import { fixture } from './helpers'

test('the analysis report promotes unresolved feature warnings into review quality', () => {
  const input: AnalysisInput = {
      sourceAssetId: 'asset',
      sourceId: 'source',
      levelId: 'level',
      calibration: {
        a: { x: 0, z: 0 },
        b: { x: 1000, z: 0 },
        knownMetres: 10,
        metresPerPixel: 0.01,
        method: 'manual',
      },
      deterministicCandidates: [],
      options: {
        mode: 'full',
        complex: false,
        engine: 'backend',
        purpose: 'rebuild',
        cloudConsent: true,
      },
    },
    quality: ModelQuality = { status: 'ready', issues: [] }
  const auditedProposal = proposal(false)
  auditedProposal.warnings.push(
    'The independent source-feature audit was unavailable; unresolved architectural features may remain.',
  )
  const inventory = buildFeatureInventoryReport({
    input,
    job: { id: 'analysis' },
    proposal: auditedProposal,
    measurements: { candidates: [boundary], report: { candidateEvidenceOmitted: 3 } },
    asset: { metadata: { width: 1000, height: 800 } },
    quality,
  })
  expect(inventory?.length).toBeGreaterThan(0)
  expect(quality.status).toBe('needs-review')
  expect(quality.issues[0]?.code).toBe('ARCHITECTURAL_FEATURE_UNRESOLVED')
  expect(quality.issues).toContainEqual(
    expect.objectContaining({ code: 'SOURCE_FEATURE_AUDIT_UNAVAILABLE', severity: 'warning' }),
  )
  expect(quality.issues).toContainEqual(
    expect.objectContaining({ code: 'SOURCE_FEATURE_EVIDENCE_TRUNCATED', severity: 'warning' }),
  )
})

test('hybrid analysis returns a plan-derived inventory before client-side generation', () => {
  const input: AnalysisInput = {
      sourceAssetId: 'asset',
      sourceId: 'source',
      levelId: 'level',
      calibration: {
        a: { x: 0, z: 0 },
        b: { x: 1000, z: 0 },
        knownMetres: 10,
        metresPerPixel: 0.01,
        method: 'manual',
      },
      deterministicCandidates: [],
      options: {
        mode: 'full',
        complex: false,
        engine: 'hybrid',
        purpose: 'interpret',
        cloudConsent: true,
      },
    },
    inventory = buildFeatureInventoryReport({
      input,
      job: { id: 'analysis' },
      proposal: proposal(false),
      measurements: { candidates: [boundary] },
      asset: { metadata: { width: 1000, height: 800 } },
      quality: { status: 'ready', issues: [] },
    })
  expect(inventory?.find((entry) => entry.id === boundary.id)).toMatchObject({
    status: 'classified',
    candidateId: boundary.id,
  })
})

test('a blocked backend rebuild reports that completeness could not be checked', () => {
  const input: AnalysisInput = {
      sourceAssetId: 'asset',
      sourceId: 'source',
      levelId: 'level',
      calibration: {
        a: { x: 0, z: 0 },
        b: { x: 1000, z: 0 },
        knownMetres: 10,
        metresPerPixel: 0.01,
        method: 'manual',
      },
      deterministicCandidates: [],
      options: {
        mode: 'full',
        complex: false,
        engine: 'backend',
        purpose: 'rebuild',
        cloudConsent: true,
      },
    },
    quality: ModelQuality = { status: 'blocked', issues: [] }
  buildFeatureInventoryReport({
    input,
    job: { id: 'analysis' },
    proposal: proposal(false),
    sourceFeatures: architecturalFeatures.parse(interpretation()),
    asset: { metadata: { width: 1000, height: 800 } },
    quality,
  })
  expect(quality.issues).toContainEqual(
    expect.objectContaining({ code: 'MODEL_COMPLETENESS_MODEL_UNAVAILABLE' }),
  )
})

test('review decisions persist only against currently unresolved inventory entries', () => {
  const result = {
    featureInventory: [
      {
        id: 'audit_0',
        sourceId: 'source',
        category: 'source-audit',
        subtype: 'overhead-cover',
        sourceBounds: { x: 0.2, y: 0.2, width: 0.3, height: 0.2 },
        levelId: 'level',
        relatedFeatureIds: [],
        confidence: 1,
        evidence: 'A dashed overhead line remains unclassified.',
        uncertaintyNotes: ['Independent audit marked this as missing.'],
        status: 'needs-review',
        generatedEntityIds: [],
      },
    ],
  }
  const reviewed = persistFeatureReviews(result, [{ featureId: 'audit_0', decision: 'confirm' }]),
    reviewedInventory = featureInventory.parse(reviewed.featureInventory)
  expect(reviewedInventory[0]).toMatchObject({ status: 'reviewed', reviewDecision: 'confirm' })
  expect(result.featureInventory[0].status).toBe('needs-review')
  expect(() => persistFeatureReviews(result, [{ featureId: 'absent', decision: 'confirm' }])).toThrow(
    'Feature is not awaiting review',
  )
  expect(() =>
    persistFeatureReviews(result, [
      { featureId: 'audit_0', decision: 'confirm' },
      { featureId: 'audit_0', decision: 'reject' },
    ]),
  ).toThrow('Review each detected feature once')
  expect(featureReview.safeParse({ featureId: 'audit_0', decision: 'modify' }).success).toBe(false)
})

test('accepted feature decisions are stored in the project under a source-stable key', () => {
  const project = fixture(),
    result = {
      featureInventory: [
        {
          id: 'audit_0',
          sourceId: 'source',
          category: 'source-audit',
          subtype: 'stair',
          sourceBounds: { x: 0.2, y: 0.2, width: 0.3, height: 0.2 },
          levelId: 'level',
          relatedFeatureIds: [],
          confidence: 0.6,
          evidence: 'Repeated tread lines and a directional arrow.',
          uncertaintyNotes: ['Destination level is unclear.'],
          status: 'needs-review',
          generatedEntityIds: [],
        },
      ],
    }
  const saved = persistProjectFeatureDecisions(project, result, [
    { featureId: 'audit_0', decision: 'modify', note: 'Keep as a guide; destination remains unknown.' },
  ])
  expect(projectSchema.safeParse(project).success).toBe(true)
  expect(projectSchema.safeParse(saved).success).toBe(true)
  expect(saved.featureDecisions).toMatchObject([
    {
      sourceId: 'source',
      featureId: 'audit_0',
      decision: 'modify',
      note: 'Keep as a guide; destination remains unknown.',
    },
  ])
  const nextAnalysis = {
    ...result.featureInventory[0],
    id: 'new-audit-id',
    sourceBounds: { x: 0.2002, y: 0.2001, width: 0.3001, height: 0.1999 },
  }
  const updated = persistProjectFeatureDecisions(saved, { featureInventory: [nextAnalysis] }, [
    { featureId: 'new-audit-id', decision: 'confirm' },
  ])
  expect(updated.featureDecisions).toHaveLength(1)
  expect(updated.featureDecisions![0]).toMatchObject({ decision: 'confirm', sourceId: 'source' })
})
