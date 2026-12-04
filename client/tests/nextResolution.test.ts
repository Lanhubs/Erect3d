import { expect, test } from 'bun:test'
import { nextResolution, qualityProfiles } from '../src/rendering/graphicsQuality'

test('nextResolution clamps DPR within the quality profile band', () => {
  // Below min DPR: pressure should not push below minDpr
  expect(nextResolution(0.5, 10, 50, 'performance')).toBe(qualityProfiles.performance.minDpr)
  // Above max DPR: pressure should not exceed maxDpr
  expect(nextResolution(2.5, 10, 50, 'high')).toBe(qualityProfiles.high.maxDpr)
})

test('nextResolution reduces DPR under memory pressure', () => {
  const before = 1.0
  const after = nextResolution(before, 10, 300, 'balanced') // memoryMB 300 > balanced 256
  expect(after).toBeLessThan(before)
  expect(after).toBeGreaterThanOrEqual(qualityProfiles.balanced.minDpr)
})

test('nextResolution increases DPR when frames are fast and memory is comfortable', () => {
  const before = 0.8
  const after = nextResolution(before, 10, 50, 'balanced') // frameMS 10 < 18, memory 50 < 256
  expect(after).toBeGreaterThan(before)
  expect(after).toBeLessThanOrEqual(qualityProfiles.balanced.maxDpr)
})

test('nextResolution holds DPR when neither pressure nor speed triggers a change', () => {
  const before = 1.0
  const after = nextResolution(before, 20, 50, 'balanced') // frameMS 20 in [18, 24], memory 50 < 256
  expect(after).toBe(before)
})

test('nextResolution returns finite values for all tiers and extreme inputs', () => {
  for (const tier of ['performance', 'balanced', 'high'] as const) {
    expect(Number.isFinite(nextResolution(0, 0, 0, tier))).toBe(true)
    expect(Number.isFinite(nextResolution(10, 1000, 10000, tier))).toBe(true)
    expect(Number.isFinite(nextResolution(-1, -1, -1, tier))).toBe(true)
  }
})

test('nextResolution never returns DPR outside the profile band regardless of input', () => {
  for (const tier of ['performance', 'balanced', 'high'] as const) {
    const profile = qualityProfiles[tier]
    for (let dpr = 0; dpr <= 5; dpr += 0.5)
      for (let frameMS = 0; frameMS <= 100; frameMS += 10)
        for (let memoryMB = 0; memoryMB <= 2000; memoryMB += 256) {
          const result = nextResolution(dpr, frameMS, memoryMB, tier)
          expect(result).toBeGreaterThanOrEqual(profile.minDpr)
          expect(result).toBeLessThanOrEqual(profile.maxDpr)
        }
  }
})
