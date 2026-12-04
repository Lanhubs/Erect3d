import { DataTexture, NoColorSpace, RepeatWrapping, RGBAFormat, Vector2 } from 'three'

export type PbrSurfaceMaps = {
  normalMap: DataTexture
  roughnessMap: DataTexture
  normalScale: Vector2
}

const baseCache = new Map<string, PbrSurfaceMaps>()
const scaledCache = new Map<string, PbrSurfaceMaps>()

function hash01(ix: number, iy: number, seed = 1337) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) * 1274126177
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function buildMaps(
  size: number,
  strength: number,
  sample: (u: number, v: number) => { h: number; r: number },
  normalScaleValue: number,
): PbrSurfaceMaps {
  const heights = new Float32Array(size * size)
  const roughData = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const { h, r } = sample(x / size, y / size)
      const idx = y * size + x
      heights[idx] = h
      const rv = Math.max(0, Math.min(255, Math.round(r * 255)))
      roughData[idx * 4] = roughData[idx * 4 + 1] = roughData[idx * 4 + 2] = rv
      roughData[idx * 4 + 3] = 255
    }
  }
  const normData = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size,
      yp = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size,
        xp = (x + 1) % size
      const dhdx = (heights[y * size + xp] - heights[y * size + xm]) * strength
      const dhdy = (heights[yp * size + x] - heights[ym * size + x]) * strength
      const len = Math.hypot(-dhdx, -dhdy, 1) || 1
      const p = (y * size + x) * 4
      normData[p] = Math.round(((-dhdx / len) * 0.5 + 0.5) * 255)
      normData[p + 1] = Math.round(((-dhdy / len) * 0.5 + 0.5) * 255)
      normData[p + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255)
      normData[p + 3] = 255
    }
  }
  const configure = (data: Uint8Array) => {
    const tex = new DataTexture(data, size, size, RGBAFormat)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.colorSpace = NoColorSpace
    tex.anisotropy = 8
    tex.generateMipmaps = true
    tex.needsUpdate = true
    return tex
  }
  return {
    normalMap: configure(normData),
    roughnessMap: configure(roughData),
    normalScale: new Vector2(normalScaleValue, normalScaleValue),
  }
}

export function pbrSurfaceMaps(key: string, repeatX = 1, repeatY = 1): PbrSurfaceMaps {
  const rx = Math.max(0.25, Math.round(repeatX * 4) / 4),
    ry = Math.max(0.25, Math.round(repeatY * 4) / 4)
  const scaledKey = `${key}:${rx}:${ry}`
  const existing = scaledCache.get(scaledKey)
  if (existing) return existing

  let base = baseCache.get(key)
  if (!base) {
    base = createPatternMaps(key)
    baseCache.set(key, base)
  }
  if (rx === 1 && ry === 1) {
    scaledCache.set(scaledKey, base)
    return base
  }
  const clone = (source: DataTexture) => {
    const t = source.clone()
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(rx, ry)
    t.needsUpdate = true
    return t
  }
  const result = {
    normalMap: clone(base.normalMap),
    roughnessMap: clone(base.roughnessMap),
    normalScale: base.normalScale,
  }
  scaledCache.set(scaledKey, result)
  return result
}

function createPatternMaps(key: string): PbrSurfaceMaps {
  const size = 128
  if (key === 'brick') {
    return buildMaps(
      size,
      2.6,
      (u, v) => {
        const row = Math.floor(v * 8),
          fu = (u * 3.65 + (row % 2) * 0.5) % 1,
          fv = (v * 8) % 1
        const mortar = fu < 0.06 || fu > 0.94 || fv < 0.1 || fv > 0.9
        const grain = hash01(Math.floor(u * 64), Math.floor(v * 64), 11) * 0.08
        return { h: mortar ? 0.25 : 0.88 + grain, r: mortar ? 0.99 : 0.86 + grain * 0.5 }
      },
      0.34,
    )
  }
  if (key === 'timber' || key === 'oak' || key === 'laminate') {
    return buildMaps(
      size,
      2.0,
      (u, v) => {
        const fu = (u * 6) % 1,
          seam = fu < 0.04 || fu > 0.96
        const streak = Math.sin(u * 110 + Math.sin(v * 14 + Math.floor(u * 6)) * 1.4) * 0.08
        return { h: seam ? 0.2 : 0.82 + streak, r: seam ? 0.95 : 0.82 - streak * 0.6 }
      },
      0.24,
    )
  }
  if (key === 'tile' || key === 'porcelain-tile') {
    return buildMaps(
      size,
      2.4,
      (u, v) => {
        const fu = (u * 2) % 1,
          fv = (v * 2) % 1
        const grout = fu < 0.035 || fu > 0.965 || fv < 0.035 || fv > 0.965
        return { h: grout ? 0.25 : 0.95, r: grout ? 0.98 : 0.78 }
      },
      0.28,
    )
  }
  if (key === 'standing-seam' || key === 'long-span-metal') {
    const ribs = key === 'long-span-metal' ? 2 : 4
    return buildMaps(
      size,
      3.0,
      (u) => {
        const f = (u * ribs) % 1
        return { h: f < 0.06 ? 1 : f < 0.1 ? 0.5 : 0.15, r: f < 0.08 ? 0.75 : 0.9 }
      },
      0.42,
    )
  }
  if (key === 'corrugated') {
    return buildMaps(
      size,
      2.8,
      (u) => {
        const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 16)
        return { h: wave, r: 0.82 + (1 - wave) * 0.12 }
      },
      0.48,
    )
  }
  if (key === 'clay-tile' || key === 'concrete-tile' || key === 'stone-coated-metal' || key === 'shingle') {
    const cols = key === 'shingle' ? 9 : 7,
      rows = key === 'shingle' ? 10 : 8
    return buildMaps(
      size,
      2.8,
      (u, v) => {
        const row = Math.floor(v * rows),
          fu = (u * cols + (row % 2) * 0.5) % 1,
          fv = (v * rows) % 1
        const gap = fu < 0.06 || fv < 0.12
        const varTile = hash01(Math.floor(u * cols), row, 29) * 0.1
        return { h: gap ? 0.2 : 0.65 + fv * 0.3 + varTile, r: gap ? 0.98 : 0.85 + varTile * 0.5 }
      },
      0.44,
    )
  }
  const smooth = key === 'marble' || key === 'polished-concrete'
  return buildMaps(
    size,
    smooth ? 0.8 : 1.4,
    (u, v) => {
      const n = hash01(Math.floor(u * size), Math.floor(v * size), 71)
      return { h: 0.5 + (n - 0.5) * 0.25, r: 0.88 + (n - 0.5) * 0.12 }
    },
    smooth ? 0.08 : 0.16,
  )
}
