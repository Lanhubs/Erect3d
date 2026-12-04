import { expect, test } from 'bun:test'
import { bundledCards, rateCard } from '../src/buildGuide/rates'
import { applyOverrides } from '../src/buildGuide/rates/overrides'
import {
  blockworkPerM2,
  concretePerM3,
  paintPerWallM2,
  roofPerM2,
  screedTilePerM2,
} from '../src/buildGuide/rates/composites'
import { buildEstimate } from '../src/buildGuide/estimate'
import { fixtureProject } from '../src/domain/fixture'
import type { BuildPlan, RateCard } from '../src/buildGuide/types'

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

const checkCard = (card: RateCard) => {
  for (const record of [card.materials, card.labour, card.trades])
    for (const [key, line] of Object.entries(record)) {
      expect(line.low).toBeLessThanOrEqual(line.high)
      expect(line.label.length).toBeGreaterThan(2)
      expect(line.unit.length).toBeGreaterThan(0)
      if (card.id !== 'custom') {
        expect(line.low).toBeGreaterThan(0)
        expect(Object.keys(record).length).toBeGreaterThan(0)
      }
      void key
    }
}

test('all four bundled cards are complete and internally consistent', () => {
  expect(bundledCards.map((card) => card.id)).toEqual(['NG', 'GH', 'KE', 'CI'])
  expect(new Set(bundledCards.map((card) => card.currency)).size).toBe(4)
  for (const card of bundledCards) checkCard(card)
})

test('the blank custom card stays empty so no money is invented', () => {
  const card = rateCard('custom')
  for (const line of Object.values(card.materials)) expect(line.low).toBe(0)
  const estimate = buildEstimate({
    building: fixtureProject().buildings[0],
    plan: plan({ country: 'custom' }),
  })
  expect(estimate.totals.total.high).toBe(0)
  expect(estimate.readiness.find((check) => check.id === 'rates')?.status).toBe('warn')
})

test('user overrides replace bundled prices and move the total', () => {
  const building = fixtureProject().buildings[0]
  const base = buildEstimate({ building, plan: plan() }).totals.total.low
  const overridden = buildEstimate({
    building,
    plan: plan({ overrides: { cement50kg: { low: 1, high: 1 }, block225: { low: 1, high: 1 } } }),
  }).totals.total.low
  expect(overridden).toBeLessThan(base)
  const card = applyOverrides(rateCard('NG'), { cement50kg: { low: 5, high: 9 } })
  expect(card.materials.cement50kg.low).toBe(5)
  expect(card.materials.cement50kg.note).toBe('Your price')
  // Overrides cannot invert: 9 becomes the high end.
  expect(card.materials.cement50kg.high).toBe(9)
})

test('composite rates stay positive and ordered', () => {
  const card = rateCard('KE')
  for (const composite of [
    blockworkPerM2(card, '225'),
    blockworkPerM2(card, '150'),
    concretePerM3(card),
    screedTilePerM2(card),
    roofPerM2(card, 'sheets'),
    roofPerM2(card, 'tiles'),
    paintPerWallM2(card),
  ]) {
    expect(composite.low).toBeGreaterThan(0)
    expect(composite.low).toBeLessThanOrEqual(composite.high)
  }
})
