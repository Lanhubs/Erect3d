import { expect, test } from 'bun:test'
import { NoColorSpace, RepeatWrapping } from 'three'
import { pbrSurfaceMaps } from '../src/rendering/pbrMaps'
import { standardMaterialKey } from '../src/rendering/standardMaterialKey'
import { wallTextureRepeat } from '../src/rendering/wallTextures'

test('pbrSurfaceMaps generates valid normalized normal and roughness maps and shares image source on repeats', () => {
  for (const key of [
    'brick',
    'plaster',
    'concrete',
    'timber',
    'standing-seam',
    'corrugated',
    'clay-tile',
    'marble',
  ]) {
    const base = pbrSurfaceMaps(key, 1, 1)
    expect(base.normalMap.colorSpace).toBe(NoColorSpace)
    expect(base.normalMap.wrapS).toBe(RepeatWrapping)
    expect(base.normalMap.wrapT).toBe(RepeatWrapping)
    expect(base.roughnessMap.colorSpace).toBe(NoColorSpace)
    expect(base.normalScale.x).toBeGreaterThan(0)
    const data = base.normalMap.image.data as Uint8Array
    expect(data.length).toBe(128 * 128 * 4)
    // Sample normal vector at pixel 0: must point forward (nz > 0 => byte > 127)
    expect(data[2]).toBeGreaterThan(127)
    const scaled = pbrSurfaceMaps(key, 4, 2)
    expect(scaled.normalMap.source).toBe(base.normalMap.source)
    expect(scaled.normalMap.repeat.x).toBe(4)
    expect(scaled.normalMap.repeat.y).toBe(2)
  }
})

test('standardMaterialKey distinguishes materials with different normal or roughness maps', () => {
  const brick = pbrSurfaceMaps('brick', 1, 1)
  const plaster = pbrSurfaceMaps('plaster', 1, 1)
  const keyA = standardMaterialKey({
    color: '#ffffff',
    normalMap: brick.normalMap,
    roughnessMap: brick.roughnessMap,
  })
  const keyB = standardMaterialKey({
    color: '#ffffff',
    normalMap: plaster.normalMap,
    roughnessMap: plaster.roughnessMap,
  })
  const keyA2 = standardMaterialKey({
    color: '#ffffff',
    normalMap: brick.normalMap,
    roughnessMap: brick.roughnessMap,
  })
  expect(keyA).toBe(keyA2)
  expect(keyA).not.toBe(keyB)
})

test('wallTextureRepeat scales proportionally with wall width and height in metres', () => {
  const [rx1, ry1] = wallTextureRepeat('brick', 2, 3)
  const [rx2, ry2] = wallTextureRepeat('brick', 6, 3)
  expect(rx2).toBeGreaterThan(rx1)
  expect(ry2).toBe(ry1)
})
