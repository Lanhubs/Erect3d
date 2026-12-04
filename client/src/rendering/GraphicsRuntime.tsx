import { createContext, useContext, useEffect, useRef, useMemo, useState, type ReactNode } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  adaptQualityWindow,
  collectGraphicsSnapshot,
  qualityProfiles,
  type ExtraInfo,
  type GraphicsSnapshot,
  type QualityMode,
  type QualityTier,
} from './graphicsQuality'
import {
  getCachedWebGpuAvailability,
  probeHardwareProfile,
  selectAutoQualityTier,
} from './hardwareCapabilities'
import { RenderResourceScope } from './RenderResources'
import { GraphicsPreparation } from './GraphicsPreparation'
import { PresentationPipeline } from './PresentationPipeline'
export type { GraphicsSnapshot } from './graphicsQuality'

export const GraphicsSettings = createContext({
  tier: 'balanced' as QualityTier,
  optimized: true,
  shadows: true,
})
export const useGraphicsSettings = () => useContext(GraphicsSettings)
export function GraphicsRuntime({
  mode,
  optimized = true,
  report,
  onResolution,
  onPrepared,
  onFailure,
  onRendered,
  renderKey,
  fixedDpr,
  levelCount = 1,
  sampleAll = false,
  children,
}: {
  mode: QualityMode
  optimized?: boolean
  report?: (snapshot: GraphicsSnapshot) => void
  onResolution?: (dpr: number) => void
  onPrepared?: () => void
  onFailure?: () => void
  onRendered?: () => void
  renderKey?: object
  fixedDpr?: number
  levelCount?: number
  sampleAll?: boolean
  children: ReactNode
}) {
  const { gl, scene, setDpr, invalidate } = useThree()
  const [autoTier, setAutoTier] = useState<QualityTier>(() =>
    selectAutoQualityTier(probeHardwareProfile(), levelCount),
  )
  useEffect(() => {
    let cancelled = false
    if (mode !== 'auto') return
    void getCachedWebGpuAvailability().then((status) => {
      if (!cancelled) setAutoTier(selectAutoQualityTier(probeHardwareProfile(status), levelCount))
    })
    return () => {
      cancelled = true
    }
  }, [mode, levelCount])
  const tier: QualityTier = mode === 'auto' ? autoTier : mode
  const skip = useMemo(
    () => new Set(import.meta.env.DEV ? new URLSearchParams(location.search).get('skip')?.split(',') : []),
    [],
  )
  const settings = useMemo(
    () => ({ tier, optimized, shadows: !skip.has('shadows') }),
    [tier, optimized, skip],
  )
  const sample = useRef({
    frames: [] as number[],
    started: 0,
    evaluated: 0,
    adapted: 0,
    slowStreak: 0,
    cpu: 0,
    submissions: 0,
  })
  const latest = useRef(report)
  latest.current = report
  const resolution = useRef(onResolution)
  resolution.current = onResolution
  const drawStats = useRef({ calls: 0, triangles: 0 })
  useEffect(() => {
    const value =
      fixedDpr ?? (tier === 'high' ? 2 : Math.min(window.devicePixelRatio || 1, qualityProfiles[tier].maxDpr))
    setDpr(value)
    resolution.current?.(value)
    sample.current = {
      frames: [],
      started: performance.now(),
      evaluated: 0,
      adapted: 0,
      slowStreak: 0,
      cpu: 0,
      submissions: 0,
    }
    invalidate()
  }, [tier, gl, setDpr, invalidate, fixedDpr])
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const original = gl.render
    gl.render = function (...args) {
      const start = performance.now()
      try {
        return original.apply(this, args)
      } finally {
        sample.current.cpu += performance.now() - start
        sample.current.submissions++
        const info = gl.info as unknown as ExtraInfo
        drawStats.current = {
          calls: info.render.drawCalls ?? info.render.calls,
          triangles: info.render.triangles,
        }
      }
    }
    return () => {
      gl.render = original
    }
  }, [gl])
  useFrame((_, delta) => {
    const now = performance.now(),
      state = sample.current
    // Idle gaps and background-tab suspension are not rendering pressure.
    if (document.hidden || (!sampleAll && delta > 0.15)) {
      state.frames = []
      state.cpu = 0
      state.submissions = 0
      state.evaluated = now
      return
    }
    state.frames.push(delta * 1000)
    if (now - state.evaluated < 2000 || state.frames.length < (sampleAll ? 12 : 45)) return
    const sorted = state.frames.toSorted((a, b) => a - b)
    const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length
    const info = gl.info as unknown as ExtraInfo,
      memory = info.memory.total
    const memoryMB = memory === undefined ? 0 : memory / 1048576
    if (optimized && fixedDpr === undefined) {
      const adapt = adaptQualityWindow({
        dpr: gl.getPixelRatio(),
        frameMS: mean,
        memoryMB,
        tier,
        mode,
        lastAdjustedAt: state.adapted,
        slowStreak: state.slowStreak,
        now,
      })
      state.slowStreak = adapt.slowStreak
      if (adapt.adjusted) {
        state.adapted = now
        if (adapt.nextTier) setAutoTier(adapt.nextTier)
        if (adapt.nextDpr !== undefined) {
          setDpr(adapt.nextDpr)
          resolution.current?.(adapt.nextDpr)
          invalidate()
        }
      }
    }
    if (import.meta.env.DEV && latest.current) {
      latest.current(collectGraphicsSnapshot(gl, scene, sorted, mean, state.cpu, drawStats.current, tier))
    }
    state.frames = []
    state.evaluated = now
    state.cpu = 0
    state.submissions = 0
  }, -100)
  return (
    <GraphicsSettings.Provider value={settings}>
      <RenderResourceScope>
        <GraphicsPreparation
          tier={tier}
          optimized={optimized}
          skip={skip}
          onPrepared={onPrepared}
          onFailure={onFailure}
        >
          <PresentationPipeline
            enabled={!skip.has('presentation')}
            onFailure={onFailure}
            onRendered={onRendered}
            renderKey={renderKey}
          />
          {children}
        </GraphicsPreparation>
      </RenderResourceScope>
    </GraphicsSettings.Provider>
  )
}
