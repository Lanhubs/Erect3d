import { HalfFloatType, WebGLRenderTarget, WebGLRenderer } from 'three'
import type { Camera, Scene } from 'three'

export type AmbientOcclusion = {
  render: () => void
  setSize: (width: number, height: number) => void
  dispose: () => void
}

/** The composer drives a real WebGL renderer; the WebGPU path has its own. */
export const supportsAmbientOcclusion = (renderer: unknown): renderer is WebGLRenderer =>
  renderer instanceof WebGLRenderer

/**
 * The ambient occlusion composer for the WebGL renderer.
 *
 * The scene is rendered once into the composer, the ground truth normal and
 * depth come from the occlusion pass, and the output pass applies the tone
 * mapping the renderer would have applied on its own. The caller falls back to
 * a direct render whenever this fails, so the viewport never stops.
 */
export async function createAmbientOcclusion(options: {
  renderer: WebGLRenderer
  scene: Scene
  camera: Camera
  width: number
  height: number
  samples?: number
}): Promise<AmbientOcclusion> {
  const { renderer, scene, camera, width, height } = options
  const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { OutputPass }] = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/GTAOPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
  ])
  const ratio = renderer.getPixelRatio()
  const target = new WebGLRenderTarget(Math.max(1, width * ratio), Math.max(1, height * ratio), {
    type: HalfFloatType,
    samples: 4,
  })
  const composer = new EffectComposer(renderer, target)
  composer.setPixelRatio(ratio)
  composer.setSize(width, height)
  composer.addPass(new RenderPass(scene, camera))
  const gtao = new GTAOPass(scene, camera, Math.max(1, width * ratio), Math.max(1, height * ratio))
  gtao.output = GTAOPass.OUTPUT.Default
  gtao.blendIntensity = 0.75
  gtao.updateGtaoMaterial({
    radius: 0.65,
    distanceExponent: 1,
    thickness: 0.5,
    scale: 1,
    samples: options.samples ?? 8,
  })
  composer.addPass(gtao)
  composer.addPass(new OutputPass())
  let released = false
  return {
    render: () => composer.render(),
    setSize: (nextWidth, nextHeight) => {
      if (released) return
      composer.setSize(nextWidth, nextHeight)
      gtao.setSize(nextWidth * ratio, nextHeight * ratio)
    },
    dispose: () => {
      if (released) return
      released = true
      ;(gtao as unknown as { dispose?: () => void }).dispose?.()
      composer.dispose()
      target.dispose()
    },
  }
}
