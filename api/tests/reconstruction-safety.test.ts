import { expect, test } from 'bun:test'
import type { AnalysisInput, Candidate, Intelligence } from '../src/contracts/analysis'
import type { Project } from '../src/contracts/project'
import { buildReconstruction } from '../src/modules/plan-analysis/reconstruction'
import { reviewModel } from '../src/modules/plan-analysis/review-model'
import { expandReconstruction } from '../src/modules/ai/compact-reconstruction'
import { validatedPlanResult } from '../src/modules/ai/plan-result'
import { convertProposal } from '../../client/src/intelligence/convertProposal'

const base = {
  confidence: 0.9,
  evidence: 'Visible source geometry',
  uncertainties: [],
  needsReview: true as const,
}
const wall: Candidate = {
  ...base,
  id: 'short-wall',
  kind: 'wall',
  points: [
    { x: 0.1, y: 0.1 },
    { x: 0.15, y: 0.1 },
  ],
  thickness: 0.002,
}
const proposal = (candidates: Candidate[]): Intelligence => ({
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  candidates,
  warnings: [],
  understanding: {
    buildingType: 'house',
    footprint: [],
    conventions: [],
    circulation: [],
    uncertainties: [],
  },
})
const fixture = (): Project => ({
  id: 'project',
  name: 'House',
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
})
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
  options: { mode: 'full', engine: 'backend', purpose: 'rebuild', complex: false, cloudConsent: true },
  deterministicCandidates: [],
}

test('a valid 0.5m AI wall survives conversion without an OpenCV candidates field', () => {
  const diagnostics: { issues: import('../src/modules/plan-analysis/quality').ModelQuality['issues'] } = {
    issues: [],
  }
  const result = buildReconstruction(
    fixture(),
    input,
    'analysis',
    proposal([wall]),
    [wall],
    { width: 1000, height: 1000 },
    true,
    diagnostics,
  )
  const walls = result.buildings[0].levels[0].walls
  expect(walls).toHaveLength(1)
  expect(Math.hypot(walls[0].end.x - walls[0].start.x, walls[0].end.z - walls[0].start.z)).toBeCloseTo(0.5)
  expect(diagnostics.issues.filter((issue) => issue.code === 'WALL_CONVERSION_LOST')).toHaveLength(0)
})

test('a rebuild whose selected walls produce no domain walls is rejected before roofing', () => {
  const degenerate: Candidate = {
    ...wall,
    id: 'degenerate',
    points: [
      { x: 0.1, y: 0.1 },
      { x: 0.1, y: 0.1 },
    ],
  }
  expect(() =>
    buildReconstruction(
      fixture(),
      input,
      'analysis',
      proposal([degenerate]),
      [degenerate],
      { width: 1000, height: 1000 },
      true,
    ),
  ).toThrow('The selected wall candidates did not produce any domain walls')
})

test('one malformed wall does not erase valid reconstruction entities', () => {
  const expanded = expandReconstruction({
    buildingType: 'residential',
    footprint: [],
    classification: 'wall-refs-v1',
    wallRefs: ['not-a-ref'],
    uncertainWallRefs: [],
    walls: [
      {
        id: 'valid-wall',
        points: [
          ['0.1', '0.1'],
          ['0.2', '0.1'],
        ],
        thickness: 0.002,
      },
      { id: 'bad-wall', points: [[0.2], [0.3, 0.3]] },
    ],
    openings: [],
    windows: [],
    rooms: [],
    columns: [],
    stairs: [],
    fixtures: [],
    warnings: [],
  })
  const result = validatedPlanResult(expanded, 1000, 1000)
  expect(result.candidates.map((candidate) => candidate.id)).toContain('valid-wall')
  expect(result.candidates.map((candidate) => candidate.id)).not.toContain('bad-wall')
  expect(result.understanding?.buildingType).toBe('house')
  expect(result.understanding?.footprint).toEqual([])
  expect(result.dispositions?.every((disposition) => disposition.decision === 'defer')).toBe(true)
})

test('unrelated provider objects still fail as schema mismatches instead of empty success', () => {
  expect(() => validatedPlanResult({ notAPlan: true }, 1000, 1000)).toThrow('AI_SCHEMA_MISMATCH')
})

test('perpendicular leaf geometry is review evidence, not a fabricated narrow door', () => {
  const host: Candidate = {
    ...wall,
    id: 'host',
    points: [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
    ],
  }
  const leaf: Candidate = {
    ...base,
    id: 'leaf',
    kind: 'door',
    wallId: 'host',
    points: [
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.2 },
    ],
  }
  const result = convertProposal(fixture(), input, 'analysis', [host, leaf], {
    width: 1000,
    height: 1000,
  })
  expect(result.document.buildings[0].levels[0].walls).toHaveLength(1)
  expect(result.document.buildings[0].levels[0].doors).toHaveLength(0)
  expect(result.warnings.join(' ')).toContain('not a supported gap')
})

test('partial selected-wall loss becomes blocking preview quality', () => {
  const degenerate: Candidate = {
    ...wall,
    id: 'degenerate',
    points: [
      { x: 0.3, y: 0.3 },
      { x: 0.3, y: 0.3 },
    ],
  }
  const job = { ...input, context: { revision: 0, candidates: [], hashes: {} } }
  const result = reviewModel(
    fixture(),
    job,
    'analysis',
    proposal([wall, degenerate]),
    [wall, degenerate],
    { width: 1000, height: 1000 },
    [],
    [],
    true,
    0,
  )
  expect(result.quality.status).toBe('blocked')
  expect(result.fidelity?.sourceWallCandidates).toBe(2)
  expect(result.fidelity?.matchedWallCandidates).toBe(1)
  expect(result.fidelity?.missingWallIds).toContain('degenerate')
  expect(
    result.quality.issues.some(
      (issue) => issue.code === 'WALL_CONVERSION_LOST' && issue.candidateId === 'degenerate',
    ),
  ).toBe(true)
})
