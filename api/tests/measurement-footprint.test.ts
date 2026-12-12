import { expect, test } from 'bun:test'
import type { Candidate, Intelligence } from '../src/contracts/analysis'
import { classifiedMeasurements } from '../src/workers/source-measurements'
import { reconcile } from '../src/modules/ai/reconcile'
import { buildableCandidates } from '../src/modules/plan-analysis/quality'
import { validateFootprint } from '../src/modules/plan-analysis/footprint-validation'

const dimensions = { width: 507, height: 370 },
  ring = [
    { x: 0.1, y: 0.15 },
    { x: 0.8, y: 0.15 },
    { x: 0.8, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ]
const raw: Candidate = {
  id: 'cv_edge_24',
  kind: 'wall',
  points: [
    { x: 0.85, y: 0.3 },
    { x: 0.85, y: 0.8 },
  ],
  thickness: 0.004,
  confidence: 0.45,
  evidence: 'Native source line',
  needsReview: true,
  uncertainties: [],
}
const source: Intelligence = {
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  candidates: [],
  warnings: [],
  understanding: {
    buildingType: 'house',
    footprint: ring,
    conventions: [],
    circulation: [],
    uncertainties: [],
  },
  dispositions: [
    {
      candidateId: raw.id,
      decision: 'confirm',
      reason: 'Corrected alignment to match the footprint east boundary',
    },
  ],
}

test('a confirmed raw stroke outside the building stays reviewable evidence rather than returning as a margin wall', () => {
  const before = structuredClone(raw),
    measured = classifiedMeasurements([raw], [source], dimensions)
  expect(measured[0].kind).toBe('unknown')
  expect(measured[0].uncertainties.join(' ')).toContain('conflicts')
  expect(
    buildableCandidates(
      reconcile(measured, [source], 'full', { ...dimensions, metresPerPixel: 0.02 }).candidates,
    ),
  ).toEqual([])
  expect(raw).toEqual(before)
})

test('source-supported perimeter and interior measurements are retained', () => {
  for (const x of [0.5, 0.8, 0.802]) {
    const measured = classifiedMeasurements(
      [{ ...raw, points: raw.points.map((point) => ({ ...point, x })) }],
      [source],
      dimensions,
    )
    expect(measured[0].kind).toBe('wall')
  }
})

test('explicit interpreted walls outside the footprint still block reconstruction instead of being silently removed', () => {
  const proposal = { ...source, candidates: [raw] },
    measured = classifiedMeasurements([raw], [proposal], dimensions)
  expect(measured[0].kind).toBe('wall')
  expect(() =>
    validateFootprint(
      proposal,
      buildableCandidates(
        reconcile(measured, [proposal], 'full', { ...dimensions, metresPerPixel: 0.02 }).candidates,
      ),
      dimensions.width,
      dimensions.height,
    ),
  ).toThrow('margins must stay empty')
})

test('uninterpreted measurements outside the footprint stay reviewable instead of blocking preview', () => {
  const unknown: Candidate = {
    ...raw,
    id: 'cv_unknown_margin',
    kind: 'unknown',
    points: [
      { x: 0.95, y: 0.3 },
      { x: 0.95, y: 0.8 },
    ],
  }
  expect(() =>
    validateFootprint(source, [unknown], dimensions.width, dimensions.height),
  ).not.toThrow()
})

test('an envelope wall ending within the measurement tolerance is not rejected as site-margin junk', () => {
  const wall: Candidate = {
    ...raw,
    id: 'cv_wall_envelope',
    kind: 'wall',
    points: [
      { x: 0.1, y: 0.3 },
      { x: 0.806, y: 0.3 },
    ],
  }
  // 6px past the east edge at 1000px wide; tolerance is 4px thick + 4px buffer.
  expect(() => validateFootprint(source, [wall], 1000, 1000)).not.toThrow()
  expect(() =>
    validateFootprint(
      source,
      [{ ...wall, points: [{ x: 0.1, y: 0.3 }, { x: 0.95, y: 0.3 }] }],
      1000,
      1000,
    ),
  ).toThrow('margins must stay empty')
})

test('a corrected explicit candidate overrides its raw measurement and missing/invalid envelopes cannot suppress evidence', () => {
  const fixed = { ...raw, points: raw.points.map((point) => ({ ...point, x: 0.8 })) },
    proposal = { ...source, candidates: [fixed] }
  const result = reconcile(classifiedMeasurements([raw], [proposal], dimensions), [proposal], 'full', {
    ...dimensions,
    metresPerPixel: 0.02,
  })
  expect(result.candidates[0].points).toEqual(fixed.points)
  expect(classifiedMeasurements([raw], [{ ...source, understanding: undefined }], dimensions)[0].kind).toBe(
    'wall',
  )
  expect(
    classifiedMeasurements(
      [raw],
      [
        {
          ...source,
          understanding: { ...source.understanding!, footprint: [ring[0], ring[2], ring[1], ring[3]] },
        },
      ],
      dimensions,
    )[0].kind,
  ).toBe('wall')
})
