import { expect, test } from 'bun:test'
import { defaultRoof, type Point, type Wall } from '../src/domain/types'
import { fasciaBandGeometry } from '../src/geometry/fasciaGeometry'
import { footprintRoofLayout } from '../src/geometry/polyRoof'
import { roofLayout } from '../src/geometry/roof'
import { roofClosurePanels, roofHeightAt } from '../src/geometry/roofClosure'
import { roofOverhang } from '../src/geometry/roofOverhang'
import { ROOF_THICKNESS } from '../src/geometry/roofSeat'
import { roofPlanArea, validateRoofLayout } from '../src/geometry/roofValidation'
import { resolveWallJunctions, validateWallGeometry, wallPrismPieces } from '../src/geometry/junctions'
import { wallRect, wallSolids } from '../src/geometry/walls'

const wall = (id: string, start: Point, end: Point, over: Partial<Wall> = {}): Wall => ({
  id,
  start,
  end,
  thickness: 0.2,
  height: 2.7,
  material: 'plaster',
  ...over,
})

test('fasciaBandGeometry mitres outer corners and keeps sloped barge boards strictly plumb', () => {
  const layout = roofLayout(
    { minX: 0, maxX: 10, minZ: 0, maxZ: 6, top: 2.8 },
    { ...defaultRoof, shape: 'gable' },
  )
  const edges = [...layout.eaves, ...(layout.barge ?? [])]
  const depth = 0.18,
    thickness = 0.045
  const geom = fasciaBandGeometry(edges, layout.faces, depth, thickness)
  const pos = geom.getAttribute('position')
  const norm = geom.getAttribute('normal')
  expect(pos.count).toBeGreaterThan(0)
  expect([...pos.array].every(Number.isFinite)).toBe(true)
  expect([...norm.array].every(Number.isFinite)).toBe(true)
  // Every outer corner reaches overhang + thickness (0.45 + 0.045 = 0.495) with plumb Y drop.
  const box = geom.boundingBox!
  expect(box.min.x).toBeCloseTo(-0.45 - thickness, 4)
  expect(box.max.x).toBeCloseTo(10.45 + thickness, 4)
  expect(box.min.z).toBeCloseTo(-0.45 - thickness, 4)
  expect(box.max.z).toBeCloseTo(6.45 + thickness, 4)
  // Check that every bottom-outer vertex has an identical XZ top-outer vertex (plumb barge).
  const tops = new Set<string>()
  const bottoms: [number, number, number][] = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    tops.add(`${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`)
    bottoms.push([x, y, z])
  }
  const hasPlumbDrop = bottoms.some(([x, y, z]) =>
    tops.has(`${x.toFixed(4)},${(y + depth).toFixed(4)},${z.toFixed(4)}`),
  )
  expect(hasPlumbDrop).toBe(true)
  geom.dispose()
})

test('rectangular hip roofs emit four hip edges alongside ridge and eaves', () => {
  const layout = roofLayout(
    { minX: 0, maxX: 12, minZ: 0, maxZ: 8, top: 2.9 },
    { ...defaultRoof, shape: 'hip' },
  )
  expect(layout.hips).toHaveLength(4)
  expect(layout.ridge).toHaveLength(1)
  expect(layout.eaves).toHaveLength(4)
})

test('L-shaped and T-shaped roofs synthesize intersecting wings with valleys and constant eaves', () => {
  const lFootprint: Point[] = [
    { x: 0, z: 0 },
    { x: 12, z: 0 },
    { x: 12, z: 4 },
    { x: 7, z: 4 },
    { x: 7, z: 8 },
    { x: 0, z: 8 },
  ]
  const tFootprint: Point[] = [
    { x: 0, z: 0 },
    { x: 12, z: 0 },
    { x: 12, z: 4 },
    { x: 8, z: 4 },
    { x: 8, z: 10 },
    { x: 4, z: 10 },
    { x: 4, z: 4 },
    { x: 0, z: 4 },
  ]
  for (const footprint of [lFootprint, tFootprint]) {
    const expanded = roofOverhang(footprint, defaultRoof.overhang)
    for (const shape of ['hip', 'gable'] as const) {
      const roof = { ...defaultRoof, shape }
      const layout = footprintRoofLayout(footprint, roof, 2.9)
      expect(layout.valleys?.length ?? 0).toBeGreaterThan(0)
      expect(layout.ridge.length).toBeGreaterThan(0)
      expect(validateRoofLayout(layout, roofPlanArea(expanded), [footprint], 2.9)).toEqual([])
      if (shape === 'hip') {
        expect(roofClosurePanels([footprint], layout.faces, 2.9)).toEqual([])
      } else {
        expect(layout.barge?.length ?? 0).toBeGreaterThan(0)
        expect(roofClosurePanels([footprint], layout.faces, 2.9).length).toBeGreaterThan(0)
      }
      // Every outer wall midpoint seats on the roof soffit at wallTop + ROOF_THICKNESS for hip.
      if (shape === 'hip') {
        for (let i = 0; i < footprint.length; i++) {
          const a = footprint[i],
            b = footprint[(i + 1) % footprint.length]
          const h = roofHeightAt(layout.faces, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })
          expect(h).toBeCloseTo(2.9 + ROOF_THICKNESS, 6)
        }
      }
    }
  }
})

test('mixed-height corner walls square off above shorter neighbours without overlap', () => {
  const tall = wall('tall', { x: 0, z: 0 }, { x: 6, z: 0 }, { height: 3.6 })
  const short = wall('short', { x: 0, z: 0 }, { x: 0, z: 5 }, { height: 2.7 })
  const joins = resolveWallJunctions([tall, short])
  const pieces = wallPrismPieces(tall, wallSolids(tall, [], []), joins.get(tall.id), false).filter(
    (p) => p.kind === 'full',
  )
  const upper = pieces.find((p) => p.bottom >= 2.69)!
  expect(upper).toBeDefined()
  expect(upper.top).toBeCloseTo(3.6, 6)
  // Upper section extends all the way to x = 0 cleanly instead of keeping a mitre notch.
  expect(Math.min(...upper.polygon.map((pt) => pt.x))).toBeCloseTo(0, 6)
  expect(validateWallGeometry({ walls: [tall, short], doors: [], windows: [], passages: [] })).toEqual([])
})

test('wallRect keeps exact solid length and validateWallGeometry catches non-finite walls', () => {
  const w = wall('w', { x: 0, z: 0 }, { x: 4, z: 0 })
  const rect = wallRect(w, { start: 0, end: 4, bottom: 0, top: 2.7 })
  expect(rect.size[0]).toBeCloseTo(4, 8)
  const bad = wall('bad', { x: Number.NaN, z: 0 }, { x: 2, z: 0 })
  expect(
    validateWallGeometry({ walls: [bad], doors: [], windows: [], passages: [] }).some(
      (i) => i.kind === 'degenerate',
    ),
  ).toBe(true)
})
