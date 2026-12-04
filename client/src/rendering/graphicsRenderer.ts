import { ACESFilmicToneMapping, WebGLRenderer } from 'three'
import type { WebGLRendererParameters } from 'three'
import { useRenderPreference } from '../state/renderPreference'
import { getCachedWebGpuAvailability } from './hardwareCapabilities'
type RendererDefaults = Omit<WebGLRendererParameters, 'canvas'> & { canvas: unknown }
export type RendererChoice = 'auto' | 'webgl' | 'webgl2'
export function legacyRenderer(defaults: RendererDefaults) {
  const renderer = new WebGLRenderer({
    ...defaults,
    canvas: defaults.canvas as HTMLCanvasElement,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  renderer.domElement.dataset.graphicsEngine = 'webgl'
  if (import.meta.env.DEV) renderer.domElement.dataset.rendererInstance = crypto.randomUUID()
  return renderer
}
export function supportsWebgl() {
  try {
    const probe = document.createElement('canvas')
    const context = probe.getContext('webgl2') || probe.getContext('webgl')
    if (!context) return typeof navigator !== 'undefined' && 'gpu' in navigator
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
export async function graphicsRenderer(defaults: RendererDefaults, choice: RendererChoice = 'auto') {
  if (choice === 'webgl') return legacyRenderer(defaults)
  if (choice === 'auto') {
    const gpuStatus = await getCachedWebGpuAvailability()
    if (gpuStatus !== 'hardware-webgpu') return legacyRenderer(defaults)
  }
  try {
    const { WebGPURenderer } = await import('three/webgpu')
    const renderer = new WebGPURenderer({
      canvas: defaults.canvas as HTMLCanvasElement,
      antialias: true,
      alpha: false,
      forceWebGL: choice === 'webgl2',
    })
    if (import.meta.env.DEV) console.info('Graphics startup: renderer initialization')
    try {
      await Promise.race([
        renderer.init(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('WebGPU init timeout')), 8000)),
      ])
    } catch (error) {
      renderer.dispose()
      if (choice === 'auto') {
        try {
          return legacyRenderer(defaults)
        } catch {
          useRenderPreference.getState().setRenderer('webgl')
        }
      }
      throw error
    }
    if (import.meta.env.DEV) console.info('Graphics startup: renderer initialized')
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.92
    renderer.domElement.dataset.graphicsEngine = (
      renderer.backend as unknown as { isWebGPUBackend?: boolean }
    ).isWebGPUBackend
      ? 'webgpu'
      : 'webgl2'
    if (import.meta.env.DEV) renderer.domElement.dataset.rendererInstance = crypto.randomUUID()
    return renderer as unknown as WebGLRenderer
  } catch (cause) {
    throw new Error('The preferred graphics renderer could not initialize.', { cause })
  }
}
