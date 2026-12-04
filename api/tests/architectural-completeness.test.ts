import { expect, test } from 'bun:test'
import type { ArchitecturalFeature } from '../src/contracts/architectural-feature'
import { validateArchitecturalCompleteness } from '../src/workers/architectural-completeness'
import { fixture } from './helpers'

const sourceWall: ArchitecturalFeature = {
  id: 'source-wall',
  category: 'wall',
  subtype: 'partition',
  sourceCoordinates: [
    { x: 0.1, y: 0.2 },
    { x: 0.5, y: 0.2 },
  ],
  sourceBounds: { x: 0.1, y: 0.2, width: 0.4, height: 0 },
  estimatedDimensions: { widthMetres: 4, depthMetres: null, heightMetres: null },
  orientationDegrees: 0,
  associatedSpaceFeatureId: null,
  levelLabel: 'Ground floor',
  sourceEvidenceIds: [],
  representedCandidateIds: [],
  representedSystemIds: [],
  relationships: [],
  confidence: 0.9,
  interpretationStatus: 'confirmed',
  modelCoverage: 'not-assessed',
  evidence: 'A source partition is visible.',
  uncertaintyNotes: [],
}

function modelAt(x: number) {
  const project = fixture(),
    level = project.buildings[0].levels[0]
  level.calibration = {
    a: { x: 0, z: 0 },
    b: { x: 1000, z: 0 },
    knownMetres: 10,
    metresPerPixel: 0.01,
    method: 'manual',
  }
  level.walls = [{ ...level.walls[0], id: 'generated-wall', start: { x, z: 1.6 }, end: { x: x + 4, z: 1.6 } }]
  project.interpretation = {
    'generated-wall': {
      origin: 'detected',
      confirmedFields: [],
      candidateId: 'wall-candidate',
    },
  }
  return project
}

const interpretedWall = {
  ...sourceWall,
  representedCandidateIds: ['wall-candidate'],
  modelCoverage: 'represented' as const,
}
const dimensions = { width: 1000, height: 800 }

test('completeness validation matches semantic entities at the source location', () => {
  const project = modelAt(1)
  const issues = validateArchitecturalCompleteness({
    sourceFeatures: [sourceWall],
    interpretedFeatures: [interpretedWall],
    project,
    levelId: project.buildings[0].levels[0].id,
    dimensions,
  })
  expect(issues).toEqual([])
})

test('a linked but spatially misplaced generated wall does not satisfy its source feature', () => {
  const project = modelAt(7)
  const issues = validateArchitecturalCompleteness({
    sourceFeatures: [sourceWall],
    interpretedFeatures: [interpretedWall],
    project,
    levelId: project.buildings[0].levels[0].id,
    dimensions,
  })
  expect(issues).toContainEqual(
    expect.objectContaining({ code: 'MODEL_COMPLETENESS_MISPLACED', candidateId: 'wall-candidate' }),
  )
})

test('a generated wall whose endpoints exceed the detected extent is reported', () => {
  const project = modelAt(1.5)
  const issues = validateArchitecturalCompleteness({
    sourceFeatures: [sourceWall],
    interpretedFeatures: [interpretedWall],
    project,
    levelId: project.buildings[0].levels[0].id,
    dimensions,
  })
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_WALL_GEOMETRY' }))
})

test('a window cannot satisfy a source feature classified as a door', () => {
  const project = modelAt(1),
    level = project.buildings[0].levels[0],
    opening = {
      ...sourceWall,
      id: 'source-door',
      category: 'opening',
      subtype: 'door',
      sourceCoordinates: [{ x: 0.2, y: 0.2 }],
      sourceBounds: { x: 0.15, y: 0.18, width: 0.1, height: 0.04 },
      representedCandidateIds: ['opening-candidate'],
      modelCoverage: 'represented',
    } as ArchitecturalFeature
  level.windows = [
    {
      id: 'generated-window',
      wallId: 'generated-wall',
      offset: 0.5,
      width: 1,
      height: 1,
      sill: 1,
    },
  ]
  project.interpretation!['generated-window'] = {
    origin: 'detected',
    confirmedFields: [],
    candidateId: 'opening-candidate',
  }
  const issues = validateArchitecturalCompleteness({
    sourceFeatures: [opening],
    interpretedFeatures: [opening],
    project,
    levelId: level.id,
    dimensions,
  })
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_ENTITY_MISSING' }))
})

test('ambiguous source features remain unresolved instead of requiring invented geometry', () => {
  const ambiguous = { ...sourceWall, interpretationStatus: 'ambiguous' as const },
    issues = validateArchitecturalCompleteness({
      sourceFeatures: [ambiguous],
      interpretedFeatures: [{ ...ambiguous, modelCoverage: 'missing' }],
      project: modelAt(7),
      levelId: fixture().buildings[0].levels[0].id,
      dimensions,
    })
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_LOW_CONFIDENCE' }))
  expect(issues.some((item) => item.code === 'MODEL_COMPLETENESS_NOT_GENERATED')).toBe(false)
})
