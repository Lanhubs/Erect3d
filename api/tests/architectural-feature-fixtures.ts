import { candidateSchema } from '../src/contracts/analysis'
import { architecturalRequirements } from '../src/contracts/architectural-requirements'

const polygon = [
  { x: 0.1, y: 0.1 },
  { x: 0.4, y: 0.1 },
  { x: 0.4, y: 0.4 },
  { x: 0.1, y: 0.4 },
]
const base = {
  subtype: 'source-supported feature',
  sourceBounds: { x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
  estimatedDimensions: { widthMetres: 3, depthMetres: 2, heightMetres: null },
  orientationDegrees: null,
  associatedSpaceFeatureId: null,
  levelLabel: 'Ground floor',
  sourceEvidenceIds: [],
  representedCandidateIds: [],
  representedSystemIds: [],
  relationships: [],
  confidence: 0.9,
  interpretationStatus: 'confirmed',
  modelCoverage: 'represented',
  evidence: 'Visible source geometry',
  uncertaintyNotes: [],
}

export function interpretation() {
  return [
    {
      ...base,
      id: 'room-1',
      category: 'room',
      sourceCoordinates: polygon,
      sourceEvidenceIds: ['room-candidate'],
      representedCandidateIds: ['room-candidate'],
    },
    {
      ...base,
      id: 'column-1',
      category: 'column',
      sourceCoordinates: [{ x: 0.32, y: 0.32 }],
      sourceBounds: { x: 0.31, y: 0.31, width: 0.02, height: 0.02 },
      sourceEvidenceIds: ['column-candidate'],
      representedCandidateIds: ['column-candidate'],
    },
    {
      ...base,
      id: 'wall-1',
      category: 'wall',
      sourceCoordinates: [
        { x: 0.1, y: 0.4 },
        { x: 0.4, y: 0.4 },
      ],
      sourceBounds: { x: 0.1, y: 0.4, width: 0.3, height: 0 },
      sourceEvidenceIds: ['wall-candidate'],
      representedCandidateIds: ['wall-candidate'],
      relationships: [{ featureId: 'room-1', relation: 'adjacent-to', evidence: 'Shared boundary' }],
    },
    {
      ...base,
      id: 'stair-1',
      category: 'stair',
      subtype: 'straight',
      sourceCoordinates: [
        { x: 0.5, y: 0.2 },
        { x: 0.6, y: 0.2 },
        { x: 0.6, y: 0.4 },
        { x: 0.5, y: 0.4 },
      ],
      sourceBounds: { x: 0.5, y: 0.2, width: 0.1, height: 0.2 },
      sourceEvidenceIds: ['stair-candidate'],
      representedCandidateIds: ['stair-candidate'],
      associatedSpaceFeatureId: 'room-1',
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
    {
      ...base,
      id: 'deck-1',
      category: 'deck',
      subtype: 'covered deck',
      sourceCoordinates: polygon,
      sourceEvidenceIds: ['deck-boundary'],
      representedCandidateIds: ['deck-boundary'],
      outdoorSpace: {
        boundaryGeometry: polygon,
        floorElevationMetres: 0,
        adjacentBuildingFeatureIds: ['wall-1'],
        boundaryIndications: ['railing'],
        columnFeatureIds: ['column-1'],
        overheadProjectionFeatureIds: ['cover-1'],
        canopyAssociationFeatureId: 'cover-1',
      },
    },
    {
      ...base,
      id: 'cover-1',
      category: 'overhead-cover',
      subtype: 'canopy',
      sourceCoordinates: [
        { x: 0.1, y: 0.1 },
        { x: 0.4, y: 0.1 },
      ],
      sourceBounds: { x: 0.1, y: 0.1, width: 0.3, height: 0 },
      sourceEvidenceIds: ['deck-boundary'],
      representedSystemIds: ['canopy-system'],
      relationships: [{ featureId: 'deck-1', relation: 'overhead-of', evidence: 'Cover lies above deck' }],
      overhead: {
        relativeFloor: 'above',
        estimatedElevationMetres: 2.8,
        supportingFeatureIds: ['column-1', 'wall-1'],
        exteriorSpaceFeatureId: 'deck-1',
      },
    },
  ]
}

export function candidates() {
  return [
    ['room-candidate', 'room', polygon],
    ['column-candidate', 'column', [{ x: 0.32, y: 0.32 }]],
    [
      'wall-candidate',
      'wall',
      [
        { x: 0.1, y: 0.4 },
        { x: 0.4, y: 0.4 },
      ],
    ],
    [
      'stair-candidate',
      'stair',
      [
        { x: 0.5, y: 0.2 },
        { x: 0.6, y: 0.2 },
        { x: 0.6, y: 0.4 },
        { x: 0.5, y: 0.4 },
      ],
    ],
    ['deck-boundary', 'architectural-boundary', polygon],
  ].map(([id, kind, points]) =>
    candidateSchema.parse({
      id,
      kind,
      points,
      confidence: 0.9,
      evidence: 'Measured from the source plan',
      uncertainties: [],
      needsReview: true,
    }),
  )
}

export const canopy = architecturalRequirements.parse({
  typology: 'house',
  systems: [
    {
      id: 'canopy-system',
      name: 'Deck canopy',
      kind: 'articulation',
      profile: 'canopy',
      material: 'concrete',
      side: 'right',
      boundaryId: 'deck-boundary',
      relatedFeatureIds: ['deck-boundary'],
      origin: 'detected',
      evidence: 'Canopy outline visible above the deck.',
      parameters: { height: 2.8, depth: 2, thickness: 0.15, spacing: 1 },
    },
  ],
})
