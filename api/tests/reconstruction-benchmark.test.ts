import { expect, test } from 'bun:test'
import type { AnalysisInput, Intelligence } from '../src/contracts/analysis'
import { reconcile } from '../src/modules/ai/reconcile'
import { evaluateReconstruction } from '../src/modules/plan-analysis/fidelity'
import { fixtureProject } from '../../client/src/domain/fixture'
import { convertProposal } from '../../client/src/intelligence/convertProposal'
import { reconstructionScenarios, type ReconstructionScenario } from './fixtures/reconstruction-scenarios'

function scenario(name: ReconstructionScenario) {
  const project = fixtureProject(`Benchmark: ${name}`),
    level = project.buildings[0].levels[0]
  Object.assign(level, {
    walls: [],
    doors: [],
    windows: [],
    rooms: [],
    slabs: [],
    furniture: [],
    stairGuides: [],
    columns: [],
    passages: [],
  })
  const dimensions = { width: 1000, height: 1000 },
    input: AnalysisInput = {
      sourceAssetId: 'asset',
      sourceId: 'source',
      levelId: level.id,
      calibration: {
        a: { x: 0, z: 0 },
        b: { x: 1000, z: 0 },
        knownMetres: 10,
        metresPerPixel: 0.01,
      },
      options: { mode: 'full', complex: false, purpose: 'rebuild', cloudConsent: true },
      deterministicCandidates: [],
    },
    proposal: Intelligence = {
      coordinatesVersion: 1,
      coordinateSystem: 'normalized-image-top-left',
      candidates: reconstructionScenarios[name],
      warnings: [],
    },
    reconciled = reconcile([], [proposal], 'full', { ...dimensions, metresPerPixel: 0.01 }),
    compiled = convertProposal(project, input, `benchmark-${name}`, reconciled.candidates, dimensions),
    metrics = evaluateReconstruction({
      source: reconstructionScenarios[name],
      project: compiled.document,
      levelId: level.id,
      scale: { ...dimensions, metresPerPixel: 0.01 },
    })
  return { metrics, warnings: compiled.warnings }
}

test('reconstruction benchmark holds its recorded baseline', () => {
  const results = Object.fromEntries(
    (Object.keys(reconstructionScenarios) as ReconstructionScenario[]).map((name) => {
      const { metrics, warnings } = scenario(name)
      return [
        name,
        {
          sourceWallCandidates: metrics.sourceWallCandidates,
          compiledWallSegments: metrics.compiledWallSegments,
          matchedWallCandidates: metrics.matchedWallCandidates,
          missingWallIds: metrics.missingWallIds,
          unmatchedCompiledWalls: metrics.unmatchedCompiledWalls,
          duplicateWallCandidates: metrics.duplicateWallCandidates,
          wallCandidateRecall: metrics.wallCandidateRecall,
          wallSegmentPrecision: metrics.wallSegmentPrecision,
          roomCount: metrics.roomCount,
          slabCount: metrics.slabCount,
          roomOverlapCount: metrics.roomOverlapCount,
          openingHostIssues: metrics.openingHostIssues,
          furnitureCount: metrics.furnitureCount,
          warnings,
        },
      ]
    }),
  )
  expect(results).toEqual({
    'clean-two-room-flat': {
      sourceWallCandidates: 5,
      compiledWallSegments: 7,
      matchedWallCandidates: 5,
      missingWallIds: [],
      unmatchedCompiledWalls: 0,
      duplicateWallCandidates: 0,
      wallCandidateRecall: 1,
      wallSegmentPrecision: 1,
      roomCount: 2,
      slabCount: 2,
      roomOverlapCount: 0,
      openingHostIssues: [],
      furnitureCount: 2,
      warnings: [],
    },
    'cross-junction-four-rooms': {
      sourceWallCandidates: 6,
      compiledWallSegments: 12,
      matchedWallCandidates: 6,
      missingWallIds: [],
      unmatchedCompiledWalls: 0,
      duplicateWallCandidates: 0,
      wallCandidateRecall: 1,
      wallSegmentPrecision: 1,
      roomCount: 4,
      slabCount: 4,
      roomOverlapCount: 0,
      openingHostIssues: [],
      furnitureCount: 0,
      warnings: [],
    },
    'duplicate-trace': {
      sourceWallCandidates: 7,
      compiledWallSegments: 7,
      matchedWallCandidates: 5,
      missingWallIds: [],
      unmatchedCompiledWalls: 0,
      duplicateWallCandidates: 2,
      wallCandidateRecall: 1,
      wallSegmentPrecision: 1,
      roomCount: 2,
      slabCount: 2,
      roomOverlapCount: 0,
      openingHostIssues: [],
      furnitureCount: 2,
      warnings: [],
    },
    'staggered-t-partitions': {
      sourceWallCandidates: 6,
      compiledWallSegments: 10,
      matchedWallCandidates: 6,
      missingWallIds: [],
      unmatchedCompiledWalls: 0,
      duplicateWallCandidates: 0,
      wallCandidateRecall: 1,
      wallSegmentPrecision: 1,
      roomCount: 3,
      slabCount: 3,
      roomOverlapCount: 0,
      openingHostIssues: [],
      furnitureCount: 1,
      warnings: [],
    },
  })
})
