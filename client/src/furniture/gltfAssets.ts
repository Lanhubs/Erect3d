import { Box3, Vector3, type Group } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const cache = new Map<string, Promise<Group | null>>()

/**
 * Loads a glTF/GLB asset once and normalizes its bounds to unit XZ footprint
 * centered on origin with base y = 0 so any FurnitureObject scales cleanly.
 */
export function loadNormalizedGltfAsset(url: string): Promise<Group | null> {
  if (!url || typeof window === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(null)
  const existing = cache.get(url)
  if (existing) return existing
  const promise = new GLTFLoader()
    .loadAsync(url)
    .then((gltf) => {
      const root = gltf.scene
      root.updateMatrixWorld(true)
      const box = new Box3().setFromObject(root)
      if (box.isEmpty()) return null
      const size = box.getSize(new Vector3())
      const center = box.getCenter(new Vector3())
      if (Math.min(size.x, size.y, size.z) <= 1e-5) return null
      root.traverse((node) => {
        if ('isMesh' in node && node.isMesh) {
          node.castShadow = true
          node.receiveShadow = true
        }
      })
      // Bake unit normalization into children offsets / scale on root.
      root.position.set(-center.x / size.x, -box.min.y / size.y, -center.z / size.z)
      root.scale.set(1 / size.x, 1 / size.y, 1 / size.z)
      return root
    })
    .catch(() => null)
  cache.set(url, promise)
  return promise
}

export function clearGltfAssetCache() {
  cache.clear()
}
