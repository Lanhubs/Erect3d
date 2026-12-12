import { expect, test } from 'bun:test'
import type { Candidate } from '../src/contracts/analysis'
import type { Project } from '../src/contracts/project'
import { duplicateWallCandidates, evaluateReconstruction } from '../src/modules/plan-analysis/fidelity'

const candidate = (id: string, points: [number, number][]): Candidate => ({
  id,
  kind: 'wall',
  points: points.map(([x, y]) => ({ x, y })),
  confidence: 0.9,
  evidence: 'Visible wall',
  uncertainties: [],
  needsReview: true,
})

test('the baseline evaluator reports duplicate walls, host errors and overlap without AI', () => {
  const source = [
    candidate('a1', [[0, 0], [1, 0]]),
    candidate('a2', [[0, 0], [1, 0]]),
    candidate('b', [[1, 0], [1, 1]]),
    candidate('missing', [[0, 1], [0, 0]]),
  ]
  expect(duplicateWallCandidates(source, { width: 1000, height: 1000, metresPerPixel: 0.01 })).toBe(1)

  const project = {
    id: 'project',
    name: 'Baseline',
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
            walls: [
              { id: 'wall-a', start: { x: 0, z: 0 }, end: { x: 8, z: 0 }, thickness: 0.2, height: 3, material: 'plaster' },
              { id: 'wall-b', start: { x: 8, z: 0 }, end: { x: 8, z: 8 }, thickness: 0.2, height: 3, material: 'plaster' },
            ],
            doors: [
              { id: 'valid', wallId: 'wall-a', offset: 1, width: 1, height: 2.1, hinge: 'left' },
              { id: 'bad', wallId: 'missing', offset: 0, width: 1, height: 2.1, hinge: 'left' },
            ],
            windows: [],
            rooms: [
              {
                id: 'room-a',
                name: 'A',
                material: 'tile',
                polygon: [
                  { x: 0, z: 0 },
                  { x: 4, z: 0 },
                  { x: 4, z: 4 },
                  { x: 0, z: 4 },
                ],
              },
              {
                id: 'room-b',
                name: 'B',
                material: 'tile',
                polygon: [
                  { x: 2, z: 2 },
                  { x: 5, z: 2 },
                  { x: 5, z: 5 },
                  { x: 2, z: 5 },
                ],
              },
            ],
          },
        ],
      },
    ],
    interpretation: {
      'wall-a': {
        origin: 'detected',
        confirmedFields: [],
        candidateId: 'a1',
        evidence: 'Mapped',
        sourceId: 'source',
        analysisId: 'analysis',
      },
      'wall-b': {
        origin: 'detected',
        confirmedFields: [],
        candidateId: 'b',
        evidence: 'Mapped',
        sourceId: 'source',
        analysisId: 'analysis',
      },
    },
  } as Project

  const metrics = evaluateReconstruction({
    source,
    project,
    levelId: 'level',
    scale: { width: 1000, height: 1000, metresPerPixel: 0.01 },
    usage: { promptTokens: 100, outputTokens: 50, totalTokens: 150 },
    elapsedMs: 250,
  })
  expect(metrics.sourceWallCandidates).toBe(4)
  expect(metrics.matchedWallCandidates).toBe(2)
  expect(metrics.missingWallIds).toEqual(['missing'])
  expect(metrics.duplicateWallCandidates).toBe(1)
  // The duplicate trace is credited to the surviving matched wall, so it is not
  // counted as a second missing wall.
  expect(metrics.wallCandidateRecall).toBeCloseTo(0.75)
  expect(metrics.unmatchedCompiledWalls).toBe(0)
  expect(metrics.wallSegmentPrecision).toBe(1)
  expect(metrics.roomOverlapCount).toBe(1)
  expect(metrics.openingHostIssues).toEqual(['bad: missing host missing'])
  expect(metrics.usage.totalTokens).toBe(150)
  expect(metrics.usage.elapsedMs).toBe(250)
  expect(metrics.usage.estimatedCost).toBeUndefined()
})

test('canonical intersection splits are credited to their single source wall', () => {
  const source = [candidate('partition', [[0.5, 0.1], [0.5, 0.9]])],
    project = {
      id: 'project',
      name: 'Split walls',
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
              walls: [
                { id: 'preview_0', start: { x: 0, z: 0 }, end: { x: 0, z: 4 }, thickness: 0.2, height: 3, material: 'plaster' },
                { id: 'preview_1', start: { x: 0, z: 4 }, end: { x: 0, z: 8 }, thickness: 0.2, height: 3, material: 'plaster' },
              ],
              doors: [],
              windows: [],
              rooms: [],
            },
          ],
        },
      ],
      interpretation: {
        preview_0: {
          origin: 'detected',
          confirmedFields: [],
          candidateId: 'partition',
          sourceId: 'source',
          analysisId: 'analysis',
        },
        preview_1: {
          origin: 'detected',
          confirmedFields: [],
          candidateId: 'partition',
          sourceId: 'source',
          analysisId: 'analysis',
        },
      },
    } as Project
  const metrics = evaluateReconstruction({ source, project, levelId: 'level' })
  expect(metrics.compiledWallSegments).toBe(2)
  expect(metrics.unmatchedCompiledWalls).toBe(0)
  expect(metrics.wallSegmentPrecision).toBe(1)
  expect(metrics.wallCandidateRecall).toBe(1)
  expect(metrics.missingWallIds).toEqual([])
})
