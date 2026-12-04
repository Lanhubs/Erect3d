import { expect, test } from 'bun:test'
import type { Wall, WindowUnit } from '../src/domain/types'
import { windowAssembly } from '../src/geometry/windowAssembly'
import { facadeWallParts } from '../src/rendering/ArchitectureFacade'

const wall: Wall = {
  id: 'wall',
  start: { x: 0, z: 0 },
  end: { x: 6, z: 0 },
  thickness: 0.24,
  height: 3,
  material: 'plaster',
}
const window: WindowUnit = {
  id: 'window',
  wallId: wall.id,
  offset: 1.5,
  width: 2.4,
  height: 1.5,
  sill: 0.9,
  type: 'casement',
  frameWidth: 0.06,
  frameDepth: 0.09,
  frameOffset: 0.02,
  mullions: 2,
  transoms: 1,
  sillProjection: 0.12,
}

test('batched and selected windows consume the same dimensioned assembly', () => {
  const assembly = windowAssembly(wall, window),
    batched = facadeWallParts(wall, [window])
  expect(batched.frames.filter((part) => part.selection?.kind === 'window')).toEqual([
    ...assembly.frame,
    ...assembly.hardware,
  ])
  expect(batched.glass).toEqual(assembly.glass)
  expect(batched.sills).toEqual(assembly.sill)
  expect(assembly.frame.every((part) => part.size[2] === window.frameDepth)).toBe(true)
  expect(assembly.glass).toHaveLength(6)
  expect(assembly.sill[0].size[2]).toBeCloseTo(wall.thickness + 2 * window.sillProjection!, 8)
})
