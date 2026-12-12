import { expect, test } from 'bun:test'
import type { Intelligence } from '../src/contracts/analysis'
import type { Project } from '../src/contracts/project'
import { modelQuality } from '../src/modules/plan-analysis/quality'

const wall = (id: string) => ({
  id,
  start: { x: 0, z: 0 },
  end: { x: 4, z: 0 },
  thickness: 0.2,
  height: 3,
  material: 'plaster' as const,
})
const proposal: Intelligence = {
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  candidates: [
    {
      id: 'w1',
      kind: 'wall',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      confidence: 0.9,
      evidence: 'Visible wall',
      uncertainties: [],
      needsReview: true,
    },
  ],
  warnings: [],
}

test('compiled duplicate walls and overlapping room finishes are independent quality errors', () => {
  const project = {
    id: 'project',
    name: 'Quality',
    modified: 1,
    units: 'm',
    sources: [],
    buildings: [
      {
        id: 'building',
        name: 'House',
        levels: [
          {
            id: 'level',
            name: 'Ground',
            elevation: 0,
            slabThickness: 0.2,
            walls: [wall('a'), wall('b')],
            doors: [],
            windows: [],
            rooms: [
              {
                id: 'room-a',
                name: 'A',
                material: 'tile',
                polygon: [
                  { x: 0, z: 0 },
                  { x: 3, z: 0 },
                  { x: 3, z: 3 },
                  { x: 0, z: 3 },
                ],
              },
              {
                id: 'room-b',
                name: 'B',
                material: 'tile',
                polygon: [
                  { x: 1, z: 1 },
                  { x: 2, z: 1 },
                  { x: 2, z: 2 },
                  { x: 1, z: 2 },
                ],
              },
            ],
          },
        ],
      },
    ],
  } as Project
  const quality = modelQuality(proposal, project, 'level')
  expect(quality.issues.some((issue) => issue.code === 'DUPLICATE_WALL' && issue.severity === 'error')).toBe(
    true,
  )
  expect(quality.issues.some((issue) => issue.code === 'ROOM_OVERLAP')).toBe(true)
})

test('a wall-less compiled proposal cannot pass as a valid building', () => {
  const project = {
    id: 'project',
    name: 'Quality',
    modified: 1,
    units: 'm',
    sources: [],
    buildings: [
      {
        id: 'building',
        name: 'House',
        levels: [
          {
            id: 'level',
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
  const quality = modelQuality(proposal, project, 'level')
  expect(quality.status).toBe('blocked')
  expect(quality.issues.some((issue) => issue.code === 'NO_WALLS' && issue.severity === 'error')).toBe(true)
})
