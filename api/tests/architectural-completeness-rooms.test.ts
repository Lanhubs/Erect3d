import { expect, test } from 'bun:test'
import type { ArchitecturalFeature } from '../src/contracts/architectural-feature'
import { validateArchitecturalCompleteness } from '../src/workers/architectural-completeness'
import { interpretation } from './architectural-feature-fixtures'
import { fixture } from './helpers'

function roomModel(name: string, rightEdge = 4) {
  const project = fixture(),
    level = project.buildings[0].levels[0]
  level.calibration = {
    a: { x: 0, z: 0 },
    b: { x: 1000, z: 0 },
    knownMetres: 10,
    metresPerPixel: 0.01,
    method: 'manual',
  }
  level.rooms = [
    {
      id: 'generated-room',
      name,
      polygon: [
        { x: 1, z: 0.8 },
        { x: rightEdge, z: 0.8 },
        { x: rightEdge, z: 3.2 },
        { x: 1, z: 3.2 },
      ],
      material: 'tile',
    },
  ]
  project.interpretation = {
    'generated-room': {
      origin: 'detected',
      confirmedFields: [],
      candidateId: 'room-candidate',
    },
  }
  const source = interpretation().find((feature) => feature.id === 'room-1') as ArchitecturalFeature & {
    category: 'room'
  }
  return {
    project,
    levelId: level.id,
    source: {
      ...source,
      subtype: 'Kitchen',
      representedCandidateIds: ['room-candidate'],
      modelCoverage: 'represented' as const,
    },
  }
}

test('a generated room must retain its detected identity', () => {
  const { project, levelId, source } = roomModel('Living room'),
    issues = validateArchitecturalCompleteness({
      sourceFeatures: [source],
      interpretedFeatures: [source],
      project,
      levelId,
      dimensions: { width: 1000, height: 800 },
    })
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_ROOM_IDENTITY' }))
})

test('a room boundary extending outside its source bounds is reported even when its center matches', () => {
  const { project, levelId, source } = roomModel('Kitchen', 4.5),
    issues = validateArchitecturalCompleteness({
      sourceFeatures: [source],
      interpretedFeatures: [source],
      project,
      levelId,
      dimensions: { width: 1000, height: 800 },
    })
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_ROOM_BOUNDARY' }))
})
