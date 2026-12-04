import { expect, test } from 'bun:test'
import { buildFeatureInventory, featureInventoryIssues } from '../src/workers/feature-inventory'
import {
  boundary,
  projectWithGeneratedCanopy,
  proposal,
} from './feature-inventory-fixtures'

test('a generated deck boundary does not satisfy a missing overhead-cover finding', () => {
  const audited = proposal(false)
  audited.sourceAuditFindings = [
    {
      category: 'overhead-cover',
      status: 'missing',
      sourceBounds: { x: 0.21, y: 0.21, width: 0.28, height: 0.18 },
      relatedFeatureIds: ['deck-boundary', 'unrecognized-candidate'],
      evidence: 'A dashed roof edge encloses the labeled deck.',
    },
  ]
  const { project } = projectWithGeneratedCanopy()
  project.interpretation = {
    'generated-boundary': {
      origin: 'detected',
      confirmedFields: [],
      candidateId: 'deck-boundary',
    },
  }
  const inventory = buildFeatureInventory({
    measured: [boundary],
    proposal: audited,
    sourceId: 'source',
    levelId: 'level',
    dimensions: { width: 1000, height: 800 },
    generatedProject: project,
    modelValidated: true,
  })
  expect(inventory.find((entry) => entry.category === 'source-audit')).toMatchObject({
    status: 'needs-review',
    relatedFeatureIds: ['deck-boundary'],
  })
  expect(featureInventoryIssues(inventory)).toContainEqual(
    expect.objectContaining({ code: 'ARCHITECTURAL_FEATURE_UNRESOLVED' }),
  )
})

test('the source audit resolves a missing canopy only when generated canopy geometry exists', () => {
  const audited = proposal(true)
  audited.sourceAuditFindings = [
    {
      category: 'overhead-cover',
      status: 'missing',
      sourceBounds: { x: 0.21, y: 0.21, width: 0.28, height: 0.18 },
      relatedFeatureIds: ['deck-boundary'],
      evidence: 'A dashed roof edge encloses the labeled deck.',
    },
  ]
  const { project } = projectWithGeneratedCanopy(),
    inventory = buildFeatureInventory({
      measured: [boundary],
      proposal: audited,
      sourceId: 'source',
      levelId: 'level',
      dimensions: { width: 1000, height: 800 },
      generatedProject: project,
      modelValidated: true,
    })
  expect(inventory.find((entry) => entry.category === 'source-audit')).toMatchObject({
    status: 'generated',
    generatedEntityIds: ['generated-canopy'],
  })
  expect(featureInventoryIssues(inventory)).toEqual([])
})

test('structured stair interpretations become traceable unresolved inventory entries', () => {
  const interpreted = proposal(false)
  interpreted.architecturalFeatures = [
    {
      id: 'ai-stair-1',
      category: 'stair',
      subtype: 'straight stair',
      sourceCoordinates: [
        { x: 0.3, y: 0.2 },
        { x: 0.4, y: 0.2 },
        { x: 0.4, y: 0.4 },
        { x: 0.3, y: 0.4 },
      ],
      sourceBounds: { x: 0.3, y: 0.2, width: 0.1, height: 0.2 },
      estimatedDimensions: { widthMetres: 0.9, depthMetres: 3, heightMetres: null },
      orientationDegrees: 0,
      associatedSpaceFeatureId: null,
      levelLabel: 'Ground floor',
      sourceEvidenceIds: ['deck-boundary'],
      representedCandidateIds: [],
      representedSystemIds: [],
      relationships: [],
      confidence: 0.8,
      interpretationStatus: 'confirmed',
      modelCoverage: 'missing',
      evidence: 'Repeated stair treads are visible at the plan centre.',
      uncertaintyNotes: ['The destination floor is not established.'],
      stair: {
        classification: 'straight',
        direction: 'ascending',
        treadCount: 8,
        estimatedWidthMetres: 0.9,
        landingPositions: [],
        openingBoundary: null,
        connectedLevels: [],
        connectionRequirements: ['Confirm the upper destination level.'],
      },
    },
  ]
  const inventory = buildFeatureInventory({
    measured: [boundary],
    proposal: interpreted,
    sourceId: 'source',
    levelId: 'level',
    dimensions: { width: 1000, height: 800 },
    modelValidated: true,
  })
  expect(inventory.find((entry) => entry.id === 'ai-stair-1')).toMatchObject({
    category: 'stair',
    status: 'needs-review',
    modelCoverage: 'missing',
    estimatedDimensions: { width: 0.9, depth: 3 },
  })
  expect(featureInventoryIssues(inventory)).toContainEqual(
    expect.objectContaining({ candidateId: 'ai-stair-1', severity: 'warning' }),
  )
})
