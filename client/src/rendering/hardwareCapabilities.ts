import type { QualityTier } from './graphicsQuality'

export type HardwareCapabilityProfile = {
  cores: number
  memoryGB?: number
  maxTextureSize: number
  softwareRenderer: boolean
  hasWebGpu: boolean
  isFallbackAdapter: boolean
  reducedMotion: boolean
}

export type WebGpuProbeStatus = 'hardware-webgpu' | 'fallback-adapter' | 'unavailable'

let cachedGpuStatus: Promise<WebGpuProbeStatus> | null = null

export async function probeWebGpuAvailability(timeoutMs = 1500): Promise<WebGpuProbeStatus> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) return 'unavailable'
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu
  if (!gpu || typeof gpu.requestAdapter !== 'function') return 'unavailable'
  try {
    const adapter = (await Promise.race([
      gpu.requestAdapter(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ])) as { isFallbackAdapter?: boolean; info?: { isFallbackAdapter?: boolean } } | null
    if (!adapter) return 'unavailable'
    const fallback = Boolean(adapter.isFallbackAdapter ?? adapter.info?.isFallbackAdapter)
    return fallback ? 'fallback-adapter' : 'hardware-webgpu'
  } catch {
    return 'unavailable'
  }
}

export function getCachedWebGpuAvailability() {
  if (!cachedGpuStatus) cachedGpuStatus = probeWebGpuAvailability()
  return cachedGpuStatus
}

export function resetWebGpuProbeCache() {
  cachedGpuStatus = null
}

const softwarePattern = /swiftshader|llvmpipe|software|basic render|microsoft basic|warp/i

export function probeHardwareProfile(gpuStatus?: WebGpuProbeStatus): HardwareCapabilityProfile {
  const nav =
    typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined
  const cores = nav?.hardwareConcurrency || 4
  const memoryGB = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : undefined
  const reducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false

  let maxTextureSize = 4096
  let softwareRenderer = false
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      if (gl) {
        maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        const rendererName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : ''
        softwareRenderer = softwarePattern.test(rendererName)
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      }
    } catch {
      // Ignore headless canvas context probe errors
    }
  }
  return {
    cores,
    memoryGB,
    maxTextureSize,
    softwareRenderer,
    hasWebGpu: gpuStatus === 'hardware-webgpu',
    isFallbackAdapter: gpuStatus === 'fallback-adapter',
    reducedMotion,
  }
}

export function selectAutoQualityTier(profile: HardwareCapabilityProfile, levelCount = 1): QualityTier {
  if (
    profile.softwareRenderer ||
    profile.isFallbackAdapter ||
    profile.reducedMotion ||
    profile.maxTextureSize < 4096 ||
    profile.cores <= 4 ||
    (profile.memoryGB !== undefined && profile.memoryGB <= 4)
  )
    return 'performance'

  if (
    profile.hasWebGpu &&
    profile.cores >= 8 &&
    (profile.memoryGB === undefined || profile.memoryGB >= 8) &&
    profile.maxTextureSize >= 8192 &&
    levelCount < 20
  )
    return 'high'

  return 'balanced'
}
