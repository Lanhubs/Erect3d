import { expect, test } from 'bun:test'
import type { Candidate, Intelligence, AnalysisInput } from '../src/contracts/analysis'
import { validateFootprint } from '../src/modules/plan-analysis/footprint-validation'
import { reconstructionScale } from '../src/modules/plan-analysis/reconstruction-scale'
import { sourceDetails } from '../src/workers/source-document'
import sharp from 'sharp'
import { buildableCandidates, modelQuality } from '../src/modules/plan-analysis/quality'
import { inspectReconstruction, type ReconstructionFidelity } from '../src/workers/validated-reconstruction'
import { fixture } from './helpers'
const ring = [
  { x: 0.1, y: 0.2 },
  { x: 0.9, y: 0.2 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
]
const proposal: Intelligence = {
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  warnings: [],
  candidates: [],
  understanding: {
    buildingType: 'house',
    footprint: ring,
    conventions: [],
    circulation: [],
    uncertainties: [],
    scale: { a: ring[0], b: ring[1], knownMetres: 10, origin: 'annotated', evidence: '10 m overall' },
  },
}
const base = {
  id: 'room',
  kind: 'room' as const,
  points: ring,
  confidence: 0.9,
  evidence: 'Interior outline',
  uncertainties: [],
  needsReview: true as const,
}
test('source footprint rejects page-margin structures and crossed room polygons, while accepting a perimeter on the footprint', () => {
  expect(() => validateFootprint(proposal, [base], 1000, 800)).not.toThrow()
  expect(() =>
    validateFootprint(
      proposal,
      [
        {
          ...base,
          id: 'margin',
          points: [
            { x: 0.1, y: 0 },
            { x: 0.9, y: 0 },
            { x: 0.9, y: 0.1 },
            { x: 0.1, y: 0.1 },
          ],
        },
      ],
      1000,
      800,
    ),
  ).toThrow('margins must stay empty')
  expect(() =>
    validateFootprint(proposal, [{ ...base, points: [ring[0], ring[2], ring[1], ring[3]] }], 1000, 800),
  ).toThrow('polygon crosses')
})
test('a room lying inside an exterior notch fails even when every corner touches the envelope', () => {
  const footprint = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 },
    { x: 0.6, y: 0.9 },
    { x: 0.6, y: 0.6 },
    { x: 0.4, y: 0.6 },
    { x: 0.4, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ]
  const room = {
    ...base,
    points: [
      { x: 0.4, y: 0.6 },
      { x: 0.6, y: 0.6 },
      { x: 0.6, y: 0.9 },
      { x: 0.4, y: 0.9 },
    ],
  }
  expect(() =>
    validateFootprint(
      { ...proposal, understanding: { ...proposal.understanding!, footprint } },
      [room],
      1000,
      800,
    ),
  ).toThrow('outside the drawn building footprint')
})
test('source-only stairs outside the envelope do not block walls; connected structures still enforce the footprint', () => {
  const guide: Candidate = {
    ...base,
    id: 'stair',
    kind: 'stair',
    points: [
      { x: 0.01, y: 0.01 },
      { x: 0.08, y: 0.01 },
      { x: 0.08, y: 0.08 },
      { x: 0.01, y: 0.08 },
    ],
  }
  expect(() => validateFootprint(proposal, [guide], 1000, 800)).not.toThrow()
  expect(() => validateFootprint(proposal, [{ ...guide, targetLevelId: 'upper' }], 1000, 800)).toThrow(
    'margins must stay empty',
  )
  expect(() =>
    validateFootprint(proposal, [{ ...guide, kind: 'wall', points: guide.points.slice(0, 2) }], 1000, 800),
  ).toThrow('margins must stay empty')
  const line = { ...guide, points: guide.points.slice(0, 2) }
  expect(buildableCandidates([base, guide, line]).map((item) => item.id)).toEqual(['room', 'stair'])
  expect(modelQuality({ ...proposal, candidates: [line] }).issues.map((issue) => issue.code)).toContain(
    'INCOMPLETE_STAIR_GUIDE',
  )
})
test('fixture corner evidence validates the same bounding box used by the editable asset converter', () => {
  const fixture: Candidate = {
    ...base,
    id: 'table',
    kind: 'furniture',
    furnitureType: 'dining-table',
    points: [
      { x: 0.3, y: 0.3 },
      { x: 0.4, y: 0.4 },
    ],
  }
  expect(() => validateFootprint(proposal, [fixture], 1000, 800)).not.toThrow()
  expect(() =>
    validateFootprint(
      proposal,
      [
        {
          ...fixture,
          points: [
            { x: 0.3, y: 0.3 },
            { x: 0.4, y: 0.3 },
          ],
        },
      ],
      1000,
      800,
    ),
  ).toThrow('has no area')
  expect(() =>
    validateFootprint(
      proposal,
      [
        {
          ...fixture,
          points: [
            { x: 0.01, y: 0.01 },
            { x: 0.2, y: 0.3 },
          ],
        },
      ],
      1000,
      800,
    ),
  ).toThrow('margins must stay empty')
})
test('server validation reports independent geometry errors together without altering or accepting the proposal', () => {
  const project = fixture(),
    level = project.buildings[0].levels[0]
  const walls: Candidate[] = ring.map((p, i) => ({
    ...base,
    id: `wall-${i}`,
    kind: 'wall',
    points: [p, ring[(i + 1) % 4]],
    thickness: 0.01,
  }))
  const column: Candidate = {
    ...base,
    id: 'outside',
    kind: 'column',
    points: [
      { x: 0, y: 0 },
      { x: 0.05, y: 0 },
      { x: 0.05, y: 0.05 },
      { x: 0, y: 0.05 },
    ],
  }
  const door: Candidate = {
    ...base,
    id: 'bad-door',
    kind: 'door',
    wallId: 'missing',
    points: [
      { x: 0.3, y: 0.2 },
      { x: 0.4, y: 0.2 },
    ],
  }
  const original = { ...proposal, candidates: [...walls, column, door] },
    before = structuredClone(original)
  const input = {
    sourceAssetId: 'asset',
    sourceId: 'source',
    levelId: level.id,
    calibration: {
      a: { x: 0, z: 0 },
      b: { x: 1000, z: 0 },
      knownMetres: 10,
      metresPerPixel: 0.01,
      method: 'auto' as const,
    },
    deterministicCandidates: [],
    options: {
      mode: 'rooms' as const,
      complex: false,
      engine: 'backend' as const,
      purpose: 'rebuild' as const,
      cloudConsent: true as const,
    },
  }
  const quality = inspectReconstruction(project, input, 'analysis', original, { width: 1000, height: 800 })
  expect(quality.status).toBe('blocked')
  expect(quality.issues.filter((item) => item.severity === 'error').map((item) => item.candidateId)).toEqual(['outside'])
  expect(quality.issues.some((issue) => issue.code === 'CONVERSION_WARNING' && issue.message.includes('bad-door'))).toBe(true)
  expect(original).toEqual(before)
  expect(project.buildings[0].levels[0].walls).toHaveLength(1)
})
test('successful validation captures fidelity metrics without another model call', () => {
  const project = fixture(),
    level = project.buildings[0].levels[0],
    walls: Candidate[] = ring.map((point, index) => ({
      ...base,
      id: `wall-${index}`,
      kind: 'wall',
      points: [point, ring[(index + 1) % 4]],
      thickness: 0.01,
    })),
    input = {
      sourceAssetId: 'asset',
      sourceId: 'source',
      levelId: level.id,
      calibration: {
        a: { x: 0, z: 0 },
        b: { x: 1000, z: 0 },
        knownMetres: 10,
        metresPerPixel: 0.01,
        method: 'auto' as const,
      },
      deterministicCandidates: [],
      options: {
        mode: 'rooms' as const,
        complex: false,
        engine: 'backend' as const,
        purpose: 'rebuild' as const,
        cloudConsent: true as const,
      },
    },
    fidelity: { metrics?: ReconstructionFidelity } = {},
    quality = inspectReconstruction(project, input, 'analysis', { ...proposal, candidates: walls }, { width: 1000, height: 800 }, fidelity)
  expect(quality.status).not.toBe('blocked')
  expect(fidelity.metrics?.sourceWallCandidates).toBe(4)
  expect(fidelity.metrics?.compiledWallSegments).toBe(4)
  expect(fidelity.metrics?.wallCandidateRecall).toBe(1)
  expect(fidelity.metrics?.wallSegmentPrecision).toBe(1)
})
test('backend annotated scale applies only to a fresh automatic reconstruction and never replaces manual or enhancement scale', () => {
  const input: AnalysisInput = {
    sourceAssetId: 'asset',
    sourceId: 'source',
    levelId: 'floor',
    calibration: {
      a: { x: 0, z: 0 },
      b: { x: 1000, z: 0 },
      knownMetres: 12,
      metresPerPixel: 0.012,
      method: 'auto',
    },
    deterministicCandidates: [],
    options: { mode: 'rooms', complex: false, engine: 'backend', purpose: 'rebuild', cloudConsent: true },
  }
  expect(reconstructionScale(input, proposal, 1000, 800).calibration.metresPerPixel).toBe(0.0125)
  expect(
    reconstructionScale(
      { ...input, calibration: { ...input.calibration, method: 'manual' } },
      proposal,
      1000,
      800,
    ).calibration.metresPerPixel,
  ).toBe(0.012)
  expect(
    reconstructionScale({ ...input, options: { ...input.options, purpose: 'enhance' } }, proposal, 1000, 800)
      .calibration.metresPerPixel,
  ).toBe(0.012)
})
test('large source images supply four overlapping server crops; small plans avoid extra provider images', async () => {
  const bytes = await sharp({ create: { width: 2600, height: 800, channels: 3, background: 'white' } })
    .png()
    .toBuffer()
  const details = await sourceDetails(bytes, 2600, 800)
  expect(details).toHaveLength(4)
  expect(details[3].region).toEqual({ x: 0.45, y: 0.45, width: 0.55, height: 0.55 })
  expect((await sharp(details[0].bytes).metadata()).width).toBe(1430)
  expect(await sourceDetails(bytes, 1000, 800)).toEqual([])
  const selected = await sourceDetails(bytes, 2600, 800, true, { x: 0.5, y: 0.1, width: 0.4, height: 0.8 })
  expect(selected[0].region.x).toBe(0.5)
  expect(selected[0].region.width).toBeCloseTo(0.22)
  expect(selected[0].region.height).toBeCloseTo(0.44)
  expect(selected.every((c) => c.region.x >= 0.5 && c.region.x + c.region.width <= 0.900001)).toBe(true)
})
test('measured features tighten only their own quadrant while empty quadrants keep broad coverage', async () => {
  const bytes = await sharp({ create: { width: 2600, height: 800, channels: 3, background: 'white' } })
      .png()
      .toBuffer(),
    feature: Candidate = {
      id: 'cv_edge_1',
      kind: 'wall',
      points: [
        { x: 0.7, y: 0.7 },
        { x: 0.9, y: 0.7 },
      ],
      confidence: 0.8,
      evidence: 'Native measurement',
      uncertainties: [],
      needsReview: true,
    },
    details = await sourceDetails(bytes, 2600, 800, true, undefined, [feature])
  expect(details).toHaveLength(4)
  const bottomRight = details.find((detail) => detail.region.x > 0.45 && detail.region.y > 0.45)!
  expect(bottomRight.region).toEqual({ x: 0.55, y: 0.55, width: 0.45, height: 0.45 })
  expect((await sharp(bottomRight.bytes).metadata()).width).toBe(1170)
  expect(details.find((detail) => detail.region.x === 0 && detail.region.y === 0)).toBeDefined()
})
