import { expect, test } from 'bun:test'
import { adaptQualityWindow, qualityProfiles, stepDownQualityTier } from '../src/rendering/graphicsQuality'
import { supportsWebgl } from '../src/rendering/graphicsRenderer'
import {
  probeHardwareProfile,
  probeWebGpuAvailability,
  resetWebGpuProbeCache,
  selectAutoQualityTier,
} from '../src/rendering/hardwareCapabilities'

test('selectAutoQualityTier adapts to software renderers, low-spec hardware, and capable desktop GPUs', () => {
  expect(
    selectAutoQualityTier({
      cores: 4,
      memoryGB: 8,
      maxTextureSize: 8192,
      softwareRenderer: false,
      hasWebGpu: false,
      isFallbackAdapter: false,
      reducedMotion: false,
    }),
  ).toBe('performance')

  expect(
    selectAutoQualityTier({
      cores: 8,
      memoryGB: 16,
      maxTextureSize: 8192,
      softwareRenderer: true,
      hasWebGpu: true,
      isFallbackAdapter: false,
      reducedMotion: false,
    }),
  ).toBe('performance')

  expect(
    selectAutoQualityTier({
      cores: 8,
      memoryGB: 16,
      maxTextureSize: 8192,
      softwareRenderer: false,
      hasWebGpu: false,
      isFallbackAdapter: false,
      reducedMotion: false,
    }),
  ).toBe('balanced')

  expect(
    selectAutoQualityTier({
      cores: 12,
      memoryGB: 16,
      maxTextureSize: 16384,
      softwareRenderer: false,
      hasWebGpu: true,
      isFallbackAdapter: false,
      reducedMotion: false,
    }),
  ).toBe('high')

  expect(
    selectAutoQualityTier(
      {
        cores: 12,
        memoryGB: 16,
        maxTextureSize: 16384,
        softwareRenderer: false,
        hasWebGpu: true,
        isFallbackAdapter: false,
        reducedMotion: false,
      },
      48,
    ),
  ).toBe('balanced')
})

test('adaptQualityWindow dampens rapid thrashing and steps auto tier down under sustained frame stalls', () => {
  const insideCooldown = adaptQualityWindow({
    dpr: 1.5,
    frameMS: 45,
    memoryMB: 100,
    tier: 'high',
    mode: 'auto',
    lastAdjustedAt: 5000,
    slowStreak: 1,
    now: 6500,
  })
  expect(insideCooldown.adjusted).toBe(false)
  expect(insideCooldown.slowStreak).toBe(2)

  const downgrade = adaptQualityWindow({
    dpr: 1.5,
    frameMS: 42,
    memoryMB: 100,
    tier: 'high',
    mode: 'auto',
    lastAdjustedAt: 1000,
    slowStreak: 1,
    now: 6000,
  })
  expect(downgrade.adjusted).toBe(true)
  expect(downgrade.nextTier).toBe('balanced')
  expect(downgrade.nextDpr).toBe(qualityProfiles.balanced.maxDpr)
  expect(stepDownQualityTier('high')).toBe('balanced')
  expect(stepDownQualityTier('balanced')).toBe('performance')
})

test('headless capability probes recover safely when WebGPU and WebGL DOM APIs are absent', async () => {
  resetWebGpuProbeCache()
  expect(await probeWebGpuAvailability(50)).toBe('unavailable')
  const profile = probeHardwareProfile('unavailable')
  expect(profile.hasWebGpu).toBe(false)
  expect(profile.cores).toBeGreaterThan(0)
  expect(supportsWebgl()).toBe(false)
})
