import { expect, test } from 'bun:test'
import { compactReconstructionSchema, expandReconstruction } from '../src/modules/ai/compact-reconstruction'
import { analysisPasses } from '../src/modules/ai/passes'
import { validatedPlanResult } from '../src/modules/ai/plan-result'
const source = {
  buildingType: 'arena',
  footprint: [
    [0.1, 0.1],
    [0.9, 0.1],
    [0.9, 0.9],
    [0.1, 0.9],
  ],
  strokeLabels: {},
  walls: [
    {
      id: 'w1',
      points: [
        [0.1, 0.1],
        [0.9, 0.1],
      ],
      thickness: 0.002,
    },
  ],
  openings: [
    {
      id: 'd1',
      kind: 'door',
      wallId: 'w1',
      points: [
        [0.3, 0.1],
        [0.4, 0.1],
      ],
      doorStyle: 'double',
    },
  ],
  rooms: [
    {
      id: 'court',
      name: 'Basketball court',
      roomCategory: 'basketball-court',
      points: [
        [0.3, 0.3],
        [0.7, 0.3],
        [0.7, 0.6],
        [0.3, 0.6],
      ],
    },
  ],
  columns: [],
  stairs: [],
  fixtures: [],
  warnings: [],
}
test('one compact interpretation retains exact geometry, hosts, sport context and review provenance', () => {
  const result = expandReconstruction(source)
  expect(result.candidates[0].points).toEqual([
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
  ])
  expect(result.candidates[0].thickness).toBe(0.002)
  expect(result.candidates[1]).toMatchObject({ wallId: 'w1', doorStyle: 'double', needsReview: true })
  expect(result.candidates[2].roomCategory).toBe('basketball-court')
  expect(result.understanding?.buildingType).toBe('arena')
  expect(JSON.stringify(compactReconstructionSchema())).not.toContain('prefixItems')
  expect(compactReconstructionSchema().required).toContain('scale')
  expect((compactReconstructionSchema().properties as Record<string, unknown>).vision).toBeUndefined()
  expect(compactReconstructionSchema().required).toContain('windows')
  const glazed = expandReconstruction({
    ...source,
    windows: [
      {
        id: 'window-source',
        wallId: 'w1',
        points: [
          [0.5, 0.1],
          [0.6, 0.1],
        ],
        windowConstruction: { mullions: 2 },
      },
    ],
  })
  expect(glazed.candidates.find((c: any) => c.id === 'window-source')).toMatchObject({
    kind: 'window',
    wallId: 'w1',
    windowConstruction: { mullions: 2 },
  })
  const bad = {
    id: 'bad',
    points: [
      [0.1, 2],
      [0.2, 0.1],
    ],
  }
  const recovered = validatedPlanResult(
    expandReconstruction({ ...source, buildingType: 'house', walls: [bad] }),
    1000,
    700,
  )
  expect(recovered.candidates.some((candidate: any) => candidate.id === 'bad')).toBe(false)
  expect(recovered.candidates.some((candidate: any) => candidate.id === 'd1')).toBe(true)
  const walls = result.candidates.filter((item: any) => item.kind === 'wall')
  const measured = walls.map((item: any, index: number) => ({ ...item, id: `cv_wall_${index}` }))
  const refs = expandReconstruction(
    {
      ...source,
      walls: [],
      wallRefs: [0, 0],
      strokeLabels: { 0: '1' },
      scale: {
        a: [0.3, 0.3],
        b: [0.7, 0.3],
        knownMetres: 28,
        origin: 'annotated',
        evidence: 'Standard FIBA basketball court',
      },
    },
    measured,
  )
  expect(refs.candidates.filter((item: any) => item.kind === 'wall')).toHaveLength(1)
  expect(refs.candidates[0].points).toEqual(measured[0].points)
  expect(refs.understanding?.scale?.origin).toBe('inferred')
  const invalidRefs = expandReconstruction({ ...source, wallRefs: [9] }, measured)
  expect(invalidRefs.candidates.some((candidate: any) => candidate.id.startsWith('cv_wall_'))).toBe(false)
  expect(invalidRefs.dispositions?.every((disposition: any) => disposition.decision === 'defer')).toBe(true)
  const hosted = expandReconstruction(
    {
      ...source,
      walls: [],
      wallRefs: [0],
      strokeLabels: { 0: '1' },
      openings: [
        {
          id: 'measured-door',
          kind: 'door',
          wallRef: 0,
          points: [
            [0.3, 0.1],
            [0.4, 0.1],
          ],
        },
      ],
    },
    measured,
  )
  expect(hosted.candidates.find((item: any) => item.kind === 'door')?.wallId).toBe(measured[0].id)
  expect(expandReconstruction(source, measured).dispositions?.[0]?.decision).toBe('defer')
})
test('dense measurement grammar stays constant while every source label remains mandatory', () => {
  const schema = compactReconstructionSchema(0)
  for (const count of [1, 25, 400, 481, 2000]) expect(compactReconstructionSchema(count)).toEqual(schema)
  const wall = expandReconstruction(source).candidates[0]
  const measured = Array.from({ length: 481 }, (_, i) => ({ ...wall, id: `cv_wall_${i}` }))
  const labels = Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [String(i * 25), '0'.repeat(Math.min(25, 481 - i * 25))]),
  )
  const input = { ...source, walls: [], openings: [], rooms: [], strokeLabels: labels }
  const result = expandReconstruction(input, measured)
  expect(result.candidates).toHaveLength(0)
  expect(result.dispositions).toHaveLength(481)
  const missing = { ...labels }
  delete missing['475']
  for (const strokeLabels of [missing, { ...labels, 475: '00000' }, { ...labels, extra: '0' }]) {
    const deferred = expandReconstruction({ ...input, strokeLabels }, measured)
    expect(deferred.dispositions?.every((disposition: any) => disposition.decision === 'defer')).toBe(true)
    expect(deferred.warnings.join(' ')).toContain('Every source measurement')
  }
  const ambiguous = expandReconstruction({ ...input, strokeLabels: { ...labels, 475: '000003' } }, measured)
  expect(ambiguous.dispositions?.filter((disposition: any) => disposition.decision === 'reject')).toHaveLength(480)
  expect(ambiguous.dispositions?.filter((disposition: any) => disposition.decision === 'defer')).toHaveLength(1)
  expect(expandReconstruction({ ...input, strokeLabels: {} }, []).dispositions).toHaveLength(0)
})
test('direct reconstruction uses one coordinated pass for simple and dense plans', () => {
  expect(analysisPasses('full', false, false, true, true)).toEqual([
    'reconstruct-model',
    'source-architectural-interpretation',
  ])
  expect(analysisPasses('full', true, false, true, true)).toEqual([
    'source-feature-inventory',
    'reconstruct-model',
    'source-architectural-interpretation',
  ])
  expect(analysisPasses('full', true, false, true, false)[0]).toBe('reconstruct-model')
  expect(analysisPasses('full', true, false, true, false)).toHaveLength(14)
  expect(analysisPasses('full', false, true, true, true)).toEqual([
    'reconstruct-model',
    'source-architectural-interpretation',
    'architecture-completion',
  ])
})
