import { expect, test } from 'bun:test'
import type { ArchitecturalFeature } from '../src/contracts/architectural-feature'
import { architecturalRelationshipIssues } from '../src/workers/architectural-completeness-relations'
import { architecturalContextRelationshipIssues } from '../src/workers/architectural-completeness-context'
import type { ModelEntity } from '../src/workers/architectural-model-entities'
import { interpretation } from './architectural-feature-fixtures'
import { fixture } from './helpers'

const sourceFeature: ArchitecturalFeature = {
  id: 'source-feature',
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
  modelCoverage: 'represented',
  evidence: 'A source-supported feature is visible.',
  uncertaintyNotes: [],
}

test('opening relationships require the generated opening to use its source-linked wall', () => {
  const opening = {
      ...sourceFeature,
      id: 'door-source',
      category: 'opening',
      relationships: [
        { featureId: 'host-wall', relation: 'hosted-by', evidence: 'Door interrupts this wall' },
      ],
    } as ArchitecturalFeature,
    host = { ...sourceFeature, id: 'host-wall' },
    openingEntity: ModelEntity = { id: 'door', kind: 'opening', wallId: 'other-wall' },
    wallEntity: ModelEntity = { id: 'wall', kind: 'wall' },
    issues = architecturalRelationshipIssues(
      [opening, host],
      new Map([
        [opening.id, [openingEntity]],
        [host.id, [wallEntity]],
      ]),
    )
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_OPENING_HOST' }))
})

test('connected walls must meet at their generated endpoints', () => {
  const first = {
      ...sourceFeature,
      id: 'first-wall',
      relationships: [{ featureId: 'second-wall', relation: 'connected-to', evidence: 'Walls meet' }],
    } as ArchitecturalFeature,
    second = { ...sourceFeature, id: 'second-wall' },
    issues = architecturalRelationshipIssues(
      [first, second],
      new Map([
        [
          first.id,
          [
            {
              id: 'wall-a',
              kind: 'wall',
              worldPoints: [
                { x: 0, z: 0 },
                { x: 1, z: 0 },
              ],
            },
          ],
        ],
        [
          second.id,
          [
            {
              id: 'wall-b',
              kind: 'wall',
              worldPoints: [
                { x: 2, z: 0 },
                { x: 3, z: 0 },
              ],
            },
          ],
        ],
      ]),
    )
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_WALL_CONNECTIVITY' }))
})

test('overhead structures need spatial or semantic association with their outdoor space', () => {
  const canopy = {
      ...sourceFeature,
      id: 'canopy-source',
      category: 'overhead-cover',
      relationships: [
        { featureId: 'deck-source', relation: 'overhead-of', evidence: 'Cover is above the deck' },
      ],
    } as ArchitecturalFeature,
    deck = { ...sourceFeature, id: 'deck-source' },
    entities = (canopyEntity: ModelEntity) =>
      new Map<string, ModelEntity[]>([
        [canopy.id, [canopyEntity]],
        [
          deck.id,
          [
            {
              id: 'deck',
              kind: 'room',
              points: [
                { x: 0.2, y: 0.2 },
                { x: 0.3, y: 0.2 },
                { x: 0.3, y: 0.3 },
                { x: 0.2, y: 0.3 },
              ],
            },
          ],
        ],
      ]),
    missingAssociation = architecturalRelationshipIssues(
      [canopy, deck],
      entities({ id: 'canopy', kind: 'roof' }),
    ),
    spatialAssociation = architecturalRelationshipIssues(
      [canopy, deck],
      entities({
        id: 'canopy',
        kind: 'roof',
        points: [
          { x: 0.1, y: 0.1 },
          { x: 0.4, y: 0.1 },
          { x: 0.4, y: 0.4 },
          { x: 0.1, y: 0.4 },
        ],
      }),
    )
  expect(missingAssociation).toContainEqual(
    expect.objectContaining({ code: 'MODEL_COMPLETENESS_ROOF_ASSOCIATION' }),
  )
  expect(spatialAssociation.some((item) => item.code === 'MODEL_COMPLETENESS_ROOF_ASSOCIATION')).toBe(false)
})

test('inferred stair connections are checked while ambiguous connections remain unresolved', () => {
  const project = fixture(),
    sourceStair = interpretation().find((feature) => feature.id === 'stair-1') as Extract<
      ArchitecturalFeature,
      { category: 'stair' }
    >,
    stair: ArchitecturalFeature = {
      ...sourceStair,
      stair: {
        ...sourceStair.stair,
        connectedLevels: [
          {
            fromLevel: 'Ground floor',
            toLevel: 'Upper floor',
            status: 'inferred',
            evidence: 'The stair appears to continue upward',
          },
        ],
      },
    },
    issues = architecturalContextRelationshipIssues(
      [stair],
      new Map([[stair.id, [{ id: 'stair-model', kind: 'stair' }]]]),
      project,
      project.buildings[0].levels[0].id,
    )
  expect(issues).toContainEqual(expect.objectContaining({ code: 'MODEL_COMPLETENESS_VERTICAL_RELATIONSHIP' }))
})
