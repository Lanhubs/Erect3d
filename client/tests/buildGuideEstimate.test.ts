import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import { takeoff, footingLengthFor } from '../src/buildGuide/takeoff'
import { buildEstimate } from '../src/buildGuide/estimate'
import type { BuildPlan } from '../src/buildGuide/types'

const plan = (over: Partial<BuildPlan> = {}): BuildPlan => ({
  version: 1,
  country: 'NG',
  ground: 'flat',
  access: 'good',
  mains: 'connected',
  tier: 'standard',
  delivery: 'owner',
  season: 'dry',
  contingencyPercent: 10,
  updated: 0,
  ...over,
})

test('takeoff classifies perimeter walls as exterior and reads the model', () => {
  const building = fixtureProject().buildings[0]
  const t = takeoff(building)
  expect(t.walls).toHaveLength(7)
  expect(t.walls.filter((row) => row.side === 'exterior')).toHaveLength(4)
  expect(t.footprint).toBeCloseTo(96)
  expect(t.floorArea).toBeCloseTo(96)
  expect(t.perimeter).toBeCloseTo(40)
  expect(t.doors).toBe(4)
  expect(t.windows).toBe(3)
  expect(t.kitchens).toBe(1)
  expect(t.roofShape).toBe('hip')
  // Net masonry area must exclude the openings cut into each wall.
  const gross = t.walls.reduce((sum, row) => sum + row.length * row.height, 0)
  expect(t.wallArea).toBeLessThan(gross)
  expect(t.openingArea).toBeGreaterThan(0)
})

test('interior partitions only get trenches when the ground floor is on grade', () => {
  const t = takeoff(fixtureProject().buildings[0])
  const exterior = t.exteriorFootingLength
  expect(footingLengthFor(t, true)).toBeCloseTo(exterior + t.interiorFootingLength)
  expect(footingLengthFor(t, false)).toBeCloseTo(exterior)
})

test('the estimate produces ordered ranges and plausible per-metre prices', () => {
  const estimate = buildEstimate({ building: fixtureProject().buildings[0], plan: plan() })
  expect(estimate.totals.total.low).toBeGreaterThan(0)
  expect(estimate.totals.total.low).toBeLessThanOrEqual(estimate.totals.total.high)
  expect(estimate.totals.perM2.low).toBeGreaterThan(100_000)
  expect(estimate.totals.perM2.high).toBeLessThan(900_000)
  // Tiers: a shell is cheaper than a standard fit-out, premium tops both.
  expect(estimate.totals.tiers.shell.low).toBeLessThan(estimate.totals.tiers.standard.low)
  expect(estimate.totals.tiers.standard.high).toBeLessThan(estimate.totals.tiers.premium.high)
  // Works < total: contingency and allowances are on top.
  expect(estimate.totals.works.high).toBeLessThan(estimate.totals.total.high)
})

test('every cost line keeps its band ordered and states its basis', () => {
  const estimate = buildEstimate({
    building: fixtureProject().buildings[0],
    plan: plan({ ground: 'rocky', access: 'poor' }),
  })
  for (const phase of estimate.budget)
    for (const entry of phase.lines) {
      expect(entry.cost.low).toBeLessThanOrEqual(entry.cost.high)
      expect(entry.basis.length).toBeGreaterThan(5)
    }
  const excavation = estimate.budget.find((phase) => phase.id === 'substructure')!.lines[0]
  expect(excavation.basis).toContain('rocky')
})

test('poor ground, poor access and contractor delivery raise the price', () => {
  const building = fixtureProject().buildings[0]
  const base = buildEstimate({ building, plan: plan() }).totals.total.low
  const hard = buildEstimate({ building, plan: plan({ ground: 'slope', access: 'poor' }) }).totals.total.low
  const contractor = buildEstimate({ building, plan: plan({ delivery: 'contractor' }) }).totals.total.low
  expect(hard).toBeGreaterThan(base)
  expect(contractor).toBeGreaterThan(base)
})

test('the programme sums its phases and the cash curve closes', () => {
  const estimate = buildEstimate({ building: fixtureProject().buildings[0], plan: plan() })
  expect(estimate.programme.phases.length).toBeGreaterThanOrEqual(6)
  const sum = estimate.programme.phases.reduce((total, phase) => total + phase.weeks.high, 0)
  expect(estimate.programme.total.high).toBeCloseTo(sum)
  expect(estimate.programme.total.low).toBeGreaterThan(4)
  const last = estimate.programme.cashflow.at(-1)
  expect(last?.cumulative ?? 0).toBeGreaterThan(0.99)
  expect(last?.cumulative ?? 1).toBeLessThanOrEqual(1.001)
})

test('readiness flags the uncalibrated fixture and an empty model', () => {
  const building = fixtureProject().buildings[0]
  const estimate = buildEstimate({ building, plan: plan() })
  expect(estimate.readiness.find((check) => check.id === 'calibration')?.status).toBe('warn')
  const empty = structuredClone(building)
  empty.levels[0].walls = []
  empty.levels[0].rooms = []
  empty.levels[0].doors = []
  empty.levels[0].windows = []
  const estimate2 = buildEstimate({ building: empty, plan: plan() })
  expect(estimate2.readiness.find((check) => check.id === 'walls')?.status).toBe('warn')
  expect(estimate2.readiness.find((check) => check.id === 'services')?.status).toBe('warn')
})
