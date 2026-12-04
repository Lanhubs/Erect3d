import { expect, test } from 'bun:test'
import type { Candidate, Intelligence } from '../src/contracts/analysis'
import { reconcile } from '../src/modules/ai/reconcile'
import { modelQuality } from '../src/modules/plan-analysis/quality'
import { vectorConflicts, vectorConflictIssues } from '../src/modules/plan-analysis/vector-reading'
import { needsSourceRepair, repairContext } from '../src/workers/repair-context'

const scale = { width: 1000, height: 800, metresPerPixel: 0.02 }
const footprint = [
  { x: 0.05, y: 0.1 },
  { x: 0.95, y: 0.1 },
  { x: 0.95, y: 0.9 },
  { x: 0.05, y: 0.9 },
]
const candidate = (item: Partial<Candidate> & Pick<Candidate, 'id' | 'kind' | 'points'>): Candidate => ({
  confidence: 0.8,
  evidence: 'C5 single stroke wall, thickness inferred',
  uncertainties: [],
  needsReview: true,
  ...item,
})
const band = candidate({
  id: 'vx_w_1',
  kind: 'wall',
  points: [
    { x: 0.1, y: 0.2 },
    { x: 0.9, y: 0.2 },
  ],
  thickness: 0.01,
})
const opening = (id: string, wallId?: string) =>
  candidate({
    id,
    kind: 'door',
    points: [
      { x: 0.5, y: 0.2 },
      { x: 0.55, y: 0.2 },
    ],
    ...(wallId ? { wallId } : {}),
  })
const proposal = (over: Partial<Intelligence> = {}): Intelligence => ({
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  candidates: [],
  warnings: [],
  understanding: {
    buildingType: 'house',
    footprint,
    conventions: [],
    circulation: [],
    uncertainties: [],
  },
  ...over,
})
const reading = (
  items: Candidate[],
  manifest: Candidate[] = [band],
  dispositions: { candidateId: string; decision: string; reason: string }[] = [],
) =>
  vectorConflicts({
    reading: items,
    manifest,
    present: new Set(items.map((item) => item.id)),
    hosts: new Set(items.filter((item) => item.kind === 'wall').map((item) => item.id)),
    dispositions,
    footprint,
  })
const codes = (items: { code: string }[]) => items.map((item) => item.code)

test('a band the drawing states and the reading drops without a reason is a recorded question', () => {
  const conflicts = reading([], [band])
  expect(codes(conflicts)).toEqual(['VECTOR_WALL_DROPPED'])
  expect(conflicts[0].question).toContain('vx_w_1')
  expect(conflicts[0].reason).toContain('no reason')
})

test('a band the reading rejects with a reason is not a silent discard', () => {
  const conflicts = reading(
    [],
    [band],
    [
      {
        candidateId: 'vx_w_1',
        decision: 'reject',
        reason: 'The drawing shows a balustrade here, not a wall',
      },
    ],
  )
  expect(conflicts).toEqual([])
})

test('an opening that names a host the reading does not contain is a recorded question', () => {
  const conflicts = reading([opening('vx_d_1', 'vx_w_2'), band])
  expect(codes(conflicts)).toEqual(['VECTOR_HOST_MISSING'])
  expect(conflicts[0].reason).toContain('vx_w_2')
})

test('an opening with no host beside a stated band is a recorded question', () => {
  expect(codes(reading([opening('vx_d_1'), band]))).toEqual(['VECTOR_HOST_ABSENT'])
  expect(codes(reading([opening('vx_d_1')], []))).toEqual([])
})

test('a second trace of a stated band is a recorded question, so the band is not drawn twice', () => {
  const traced = candidate({
    id: 'ai_wall_1',
    kind: 'wall',
    points: [
      { x: 0.12, y: 0.202 },
      { x: 0.88, y: 0.202 },
    ],
  })
  const conflicts = reading([traced, band])
  expect(codes(conflicts)).toEqual(['VECTOR_WALL_DUPLICATE'])
  expect(conflicts[0].question).toContain('vx_w_1')
})

test('a stated room outside the declared footprint is a recorded question', () => {
  const room = candidate({
    id: 'vx_r_1',
    kind: 'room',
    points: [
      { x: 0.96, y: 0.2 },
      { x: 0.99, y: 0.2 },
      { x: 0.99, y: 0.3 },
    ],
  })
  const inside = candidate({
    id: 'vx_r_2',
    kind: 'room',
    points: [
      { x: 0.2, y: 0.3 },
      { x: 0.4, y: 0.3 },
      { x: 0.4, y: 0.5 },
    ],
  })
  expect(codes(reading([room, inside, band]))).toEqual(['VECTOR_ROOM_OUTSIDE'])
  expect(codes(reading([inside, band]))).toEqual([])
})

test('a reading that agrees with the drawing raises no question', () => {
  expect(reading([opening('vx_d_1', 'vx_w_1'), band])).toEqual([])
})

test('the recorded question reaches the ledger and the review of the reconciled reading', () => {
  const degenerate = candidate({ id: 'vx_w_9', kind: 'wall', points: [{ x: 0.5, y: 0.5 }] })
  const result = reconcile([degenerate], [proposal()], 'full', scale)
  const ambiguities = result.understanding?.ambiguities || []
  expect(ambiguities.map((entry) => entry.id)).toContain('vx_c_drop_vx_w_9')
  expect(ambiguities[0].chosen.length).toBeGreaterThan(0)
  expect(result.warnings.join(' ')).toContain('VECTOR_WALL_DROPPED')
  const issues = modelQuality(result)
  expect(codes(issues.issues)).toContain('VECTOR_READING_CONFLICT')
  expect(issues.status).toBe('needs-review')
})

test('a reading that agrees with the drawing changes no existing proposal', () => {
  const result = reconcile([band], [proposal()], 'full', scale)
  expect(result.understanding?.ambiguities).toBeUndefined()
  expect(result.warnings).toEqual([])
})

test('a conflict with the drawing is repaired sparsely, without a coverage audit', () => {
  const degenerate = candidate({ id: 'vx_w_9', kind: 'wall', points: [{ x: 0.5, y: 0.5 }] })
  const result = reconcile([degenerate], [proposal()], 'full', scale)
  const quality = modelQuality(result)
  expect(needsSourceRepair(quality)).toBe(true)
  const context = repairContext(
    {
      width: 1000,
      height: 800,
      mime: 'image/png',
      bytes: new Uint8Array(),
      candidates: result.candidates,
      pass: 'validated-model-repair',
    } as never,
    result,
    quality,
  )
  expect(context.validationIssues?.join(' ')).toContain('VECTOR_READING_CONFLICT')
  expect(context.validationIssues?.join(' ')).not.toContain('Audit the complete circulation')
})

test('the review issues name the element each recorded question is about', () => {
  const conflicts = reading([], [band])
  const issues = vectorConflictIssues({
    ...proposal(),
    understanding: {
      ...proposal().understanding!,
      ambiguities: conflicts.map((conflict) => ({
        id: conflict.id,
        question: conflict.question,
        chosen: conflict.chosen,
        reason: conflict.reason,
      })),
    },
  })
  expect(issues[0].candidateId).toBe('vx_w_1')
})
