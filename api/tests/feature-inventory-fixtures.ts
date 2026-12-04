import type { Candidate, Intelligence } from '../src/contracts/analysis'
import { fixture } from './helpers'

export const boundary: Candidate = {
  id: 'deck-boundary',
  kind: 'architectural-boundary',
  points: [
    { x: 0.2, y: 0.2 },
    { x: 0.5, y: 0.2 },
    { x: 0.5, y: 0.4 },
    { x: 0.2, y: 0.4 },
  ],
  confidence: 0.9,
  evidence: 'A raised outdoor platform boundary',
  uncertainties: [],
  needsReview: true,
}

export function proposal(overheadSystem: boolean): Intelligence {
  return {
    coordinatesVersion: 1,
    coordinateSystem: 'normalized-image-top-left',
    candidates: [boundary],
    warnings: [],
    sourceText: {
      version: 1,
      status: 'ready',
      engine: 'tesseract-local',
      items: [
        {
          id: 'deck-label',
          text: 'DECK',
          confidence: 0.95,
          bounds: { x: 0.25, y: 0.25, width: 0.1, height: 0.03 },
        },
      ],
      warnings: [],
    },
    labelReadings: [
      {
        sourceId: 'deck-label',
        role: 'space',
        reading: 'Deck',
        candidateIds: ['deck-boundary'],
        reason: 'Label overlaps the measured outdoor boundary.',
      },
    ],
    ...(overheadSystem
      ? {
          architecturalRequirements: {
            typology: 'house' as const,
            systems: [
              {
                id: 'deck-canopy',
                name: 'Deck canopy',
                kind: 'articulation' as const,
                profile: 'canopy' as const,
                material: 'concrete' as const,
                side: 'right' as const,
                boundaryId: 'deck-boundary',
                relatedFeatureIds: ['deck-boundary'],
                origin: 'detected' as const,
                evidence: 'Overhead canopy traced from the source.',
                parameters: { height: 2.8, depth: 1, thickness: 0.15, spacing: 1 },
              },
            ],
          },
        }
      : {}),
  }
}

export function projectWithGeneratedCanopy() {
  const project = fixture(),
    levelId = project.buildings[0].levels[0].id
  project.buildings[0].systems = {
    version: 1,
    typology: 'house',
    systems: [
      {
        id: 'generated-canopy',
        name: 'Deck canopy',
        levelId,
        sourceCandidateId: 'deck-boundary',
        relatedFeatureIds: ['deck-boundary'],
        origin: 'detected',
        evidence: 'Overhead canopy traced from the source.',
        color: '#ffffff',
        elevation: 0,
        kind: 'articulation',
        profile: 'canopy',
        material: 'concrete',
        path: [
          { x: 2, z: 2 },
          { x: 5, z: 2 },
        ],
        height: 2.8,
        depth: 1,
        thickness: 0.15,
        spacing: 1,
        side: 'right',
      },
    ],
  }
  return { project, levelId }
}
