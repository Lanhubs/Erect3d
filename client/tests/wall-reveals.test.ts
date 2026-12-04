import { expect, test } from 'bun:test'
import { baseGap, revealBand, revealDepth, revealPieces } from '../src/rendering/wallReveals'
import { wallSolids } from '../src/geometry/walls'
import type { Door, Wall } from '../src/domain/types'

const wall = (overrides: Partial<Wall> = {}): Wall => ({
  id: 'w1',
  start: { x: 0, z: 0 },
  end: { x: 6, z: 0 },
  thickness: 0.2,
  height: 2.7,
  material: 'plaster',
  ...overrides,
})
const door = (offset: number, width = 0.9, height = 2.1): Door => ({
  id: `d${offset}`,
  wallId: 'w1',
  offset,
  width,
  height,
  hinge: 'left',
})

test('a solid draws a recessed core and two skins that stop short of its edges', () => {
  const wall1 = wall()
  const solid = wallSolids(wall1, [door(2)], [], [])[0]
  const pieces = revealPieces(wall1, solid)
  expect(pieces).toHaveLength(3)
  const core = pieces.find((piece) => piece.kind === 'core')!
  const skins = pieces.filter((piece) => piece.kind === 'skin')
  expect(core.size[2]).toBeCloseTo(wall1.thickness - 2 * revealDepth, 6)
  expect(skins).toHaveLength(2)
  for (const skin of skins) {
    expect(skin.size[2]).toBeCloseTo(revealDepth, 6)
    expect(skin.size[0]).toBeCloseTo(solid.end - solid.start - 2 * revealBand, 6)
  }
  // The skins carry the wall's faces; the core sits a reveal deeper.
  const shift = (wall1.thickness - revealDepth) / 2
  const faces = skins.map((skin) => skin.center[2]).sort((a, b) => a - b)
  expect(faces[0]).toBeCloseTo(-shift, 6)
  expect(faces[1]).toBeCloseTo(shift, 6)
  expect(core.center[2]).toBeCloseTo(0, 6)
})

test('the wall base carries a shadow gap and a lintel does not', () => {
  const wall1 = wall()
  const solids = wallSolids(wall1, [door(2)], [], [])
  const base = revealPieces(wall1, solids[0]).filter((piece) => piece.kind === 'skin')[0]
  expect(base.size[1]).toBeCloseTo(wall1.height - baseGap, 6)
  expect(base.center[1]).toBeCloseTo((baseGap + wall1.height) / 2, 6)
  const lintel = solids.find((solid) => solid.bottom > 0)!
  const above = revealPieces(wall1, lintel).filter((piece) => piece.kind === 'skin')[0]
  expect(above.size[1]).toBeCloseTo(lintel.top - lintel.bottom, 6)
  expect(above.center[1]).toBeCloseTo((lintel.top + lintel.bottom) / 2, 6)
})

test('the reveal depth and the shadow gap stay inside the agreed sizes', () => {
  expect(revealDepth).toBeGreaterThanOrEqual(0.04)
  expect(revealDepth).toBeLessThanOrEqual(0.06)
  expect(baseGap).toBeGreaterThanOrEqual(0.015)
  expect(baseGap).toBeLessThanOrEqual(0.02)
})

test('a thin wall keeps a core and a wall with no core draws no reveal', () => {
  const thin = wall({ thickness: 0.06 })
  const solid = wallSolids(thin, [], [], [])[0]
  const pieces = revealPieces(thin, solid)
  const core = pieces.find((piece) => piece.kind === 'core')!
  expect(core.size[2]).toBeGreaterThanOrEqual(0.02)
  expect(core.size[2]).toBeLessThan(thin.thickness)
  const hollow = wall({ thickness: 0.02 })
  expect(revealPieces(hollow, wallSolids(hollow, [], [], [])[0])).toHaveLength(0)
})

test('a short solid keeps a skin on both faces', () => {
  const stub = wall({ end: { x: 0.1, z: 0 } })
  const pieces = revealPieces(stub, wallSolids(stub, [], [], [])[0])
  const skins = pieces.filter((piece) => piece.kind === 'skin')
  expect(skins).toHaveLength(2)
  for (const skin of skins) expect(skin.size[0]).toBeGreaterThan(0)
})

test('a curved wall reveals every span and only trims the ends', () => {
  const curved = wall({
    curve: { center: { x: 0, z: 10 }, radius: 10, startAngle: -Math.PI / 2, endAngle: -Math.PI / 2 + 0.6 },
  })
  const solid = wallSolids(curved, [], [], [])[0]
  const pieces = revealPieces(curved, solid)
  const cores = pieces.filter((piece) => piece.kind === 'core')
  expect(cores.length).toBeGreaterThan(3)
  expect(pieces.filter((piece) => piece.kind === 'skin')).toHaveLength(cores.length * 2)
  const first = pieces.find((piece) => piece.kind === 'skin')!
  const last = pieces.filter((piece) => piece.kind === 'skin').at(-1)!
  expect(first.size[0]).toBeLessThan(cores[0].size[0])
  expect(last.size[0]).toBeLessThan(cores.at(-1)!.size[0])
})
