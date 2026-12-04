import { describe, expect, test } from 'bun:test'
import { applyAdvice, isKnownRate, knownRateKeys } from '../src/buildGuide/advice'
import { rateCard } from '../src/buildGuide/rates'
import { defaultBuildPlan } from '../src/domain/buildPlan'

const card = rateCard('KE')

describe('the AI may suggest a price, never set one', () => {
  test('a suggestion for a line the card has is applied as the user own price', () => {
    const plan = defaultBuildPlan()
    const next = applyAdvice(plan, { key: 'cement50kg', low: 800, high: 950, reason: 'rains' }, card)
    expect(next.overrides?.cement50kg).toEqual({ low: 800, high: 950 })
    expect(next.country).toBe(plan.country)
    expect(next.tier).toBe(plan.tier)
    expect(next.contingencyPercent).toBe(plan.contingencyPercent)
  })

  test('a suggestion for a line the card does not have changes nothing', () => {
    const plan = defaultBuildPlan()
    const next = applyAdvice(plan, { key: 'unobtainium', low: 1, high: 2, reason: 'because' }, card)
    expect(next).toBe(plan)
    expect(next.overrides).toBeUndefined()
  })

  test('a reversed or negative range is tidied, never trusted', () => {
    const plan = defaultBuildPlan()
    const reversed = applyAdvice(plan, { key: 'cement50kg', low: 950, high: 800, reason: 'x' }, card)
    expect(reversed.overrides?.cement50kg).toEqual({ low: 800, high: 950 })
    const negative = applyAdvice(plan, { key: 'cement50kg', low: -5, high: -1, reason: 'x' }, card)
    expect(negative.overrides?.cement50kg).toEqual({ low: 0, high: 0 })
  })

  test('accepting one suggestion leaves the other prices alone', () => {
    const plan = {
      ...defaultBuildPlan(),
      overrides: { sand: { low: 12000, high: 15000 } },
    }
    const next = applyAdvice(plan, { key: 'cement50kg', low: 800, high: 900, reason: 'x' }, card)
    expect(next.overrides?.sand).toEqual({ low: 12000, high: 15000 })
    expect(next.overrides?.cement50kg).toEqual({ low: 800, high: 900 })
  })

  test('every card line can be named, and nothing else can', () => {
    const keys = knownRateKeys(card)
    expect(keys.length).toBeGreaterThan(20)
    expect(isKnownRate(card, keys[0])).toBe(true)
    expect(isKnownRate(card, 'not-a-line')).toBe(false)
  })
})
