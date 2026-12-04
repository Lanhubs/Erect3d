import { expect, test } from 'bun:test'
import type { Point, Wall } from '../src/domain/types'
import {
  polygonArea,
  resolveWallJunctions,
  solidSpans,
  spanPolygon,
  validPolygon,
  wallPrismGeometry,
  wallPrismPieces,
  wallSpans,
  type WallJoin,
} from '../src/geometry/junctions'

const wall = (id: string, start: Point, end: Point, over: Partial<Wall> = {}): Wall => ({
  id,
  start,
  end,
  thickness: 0.2,
  height: 2.7,
  material: 'plaster',
  ...over,
})
const solid = { start: 0, end: 6, bottom: 0, top: 2.7 }
const polygons = (w: Wall, joins: Map<string, WallJoin>) => wallSpans(w, joins.get(w.id)).map(spanPolygon)

function intersectionArea(subject: Point[], clip: Point[]) {
  const direction = Math.sign(polygonArea(clip)) || 1
  let output = subject
  for (let i = 0; i < clip.length && output.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length],
      input = output,
      inside = (p: Point) => direction * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) >= -1e-8
    output = []
    for (let j = 0; j < input.length; j++) {
      const current = input[j],
        previous = input[(j + input.length - 1) % input.length],
        currentInside = inside(current),
        previousInside = inside(previous)
      if (currentInside !== previousInside) {
        const dx = current.x - previous.x,
          dz = current.z - previous.z,
          ex = b.x - a.x,
          ez = b.z - a.z,
          denominator = dx * ez - dz * ex
        if (Math.abs(denominator) > 1e-10) {
          const t = ((a.x - previous.x) * ez - (a.z - previous.z) * ex) / denominator
          output.push({ x: previous.x + t * dx, z: previous.z + t * dz })
        }
      }
      if (currentInside) output.push(current)
    }
  }
  return output.length >= 3 ? Math.abs(polygonArea(output)) : 0
}

test('an unjoined solid is an exact rectangle without the old length fudge', () => {
  const w = wall('a', { x: 0, z: 0 }, { x: 6, z: 0 }),
    pieces = wallPrismPieces(w, [solid], undefined, false),
    full = pieces.find((piece) => piece.kind === 'full')!
  expect(Math.abs(polygonArea(full.polygon))).toBeCloseTo(1.2, 8)
  expect(full.polygon.map((p) => p.x).sort((a, b) => a - b)).toEqual([0, 0, 6, 6])
  expect(pieces.some((piece) => piece.kind === 'skirting')).toBe(true)
})

test('a 90-degree corner shares one mitred edge and has no overlapping plan area', () => {
  const a = wall('a', { x: 0, z: 0 }, { x: 6, z: 0 }),
    b = wall('b', { x: 0, z: 0 }, { x: 0, z: 6 }),
    joins = resolveWallJunctions([a, b]),
    capA = wallSpans(a, joins.get(a.id))[0].startCap,
    capB = wallSpans(b, joins.get(b.id))[0].startCap
  expect(capA.joined).toBe(true)
  expect(capA.left).toEqual({ x: 0.1, z: 0.1 })
  expect(capA.right).toEqual({ x: -0.1, z: -0.1 })
  expect(capA.left).toEqual(capB.right)
  expect(capA.right).toEqual(capB.left)
  const [pa] = polygons(a, joins),
    [pb] = polygons(b, joins)
  expect(validPolygon(pa) && validPolygon(pb)).toBe(true)
  expect(intersectionArea(pa, pb)).toBeLessThan(1e-8)
})

test('a T junction butts the terminating wall to the through wall face', () => {
  const a = wall('a', { x: -3, z: 0 }, { x: 3, z: 0 }),
    b = wall('b', { x: 0, z: 0 }, { x: 0, z: 4 }),
    joins = resolveWallJunctions([a, b]),
    join = joins.get(b.id)!
  expect(join.start.kind).toBe('butt')
  const cap = wallSpans(b, join)[0].startCap
  expect(cap.left).toEqual({ x: -0.1, z: 0.1 })
  expect(cap.right).toEqual({ x: 0.1, z: 0.1 })
  expect(intersectionArea(polygons(a, joins)[0], polygons(b, joins)[0])).toBeLessThan(1e-8)
})

test('a crossing splits the lower-priority wall at both faces of the through wall', () => {
  const a = wall('a', { x: -4, z: 0 }, { x: 4, z: 0 }, { kind: 'exterior' }),
    b = wall('b', { x: 0, z: -4 }, { x: 0, z: 4 }, { kind: 'interior' }),
    joins = resolveWallJunctions([a, b]),
    spansB = wallSpans(b, joins.get(b.id))
  expect(joins.get(a.id)!.crosses).toHaveLength(0)
  expect(joins.get(b.id)!.crosses).toHaveLength(1)
  expect(spansB).toHaveLength(2)
  expect(spansB[0].endCap.left.z).toBeCloseTo(-0.1)
  expect(spansB[1].startCap.left.z).toBeCloseTo(0.1)
  for (const polygon of polygons(b, joins))
    expect(intersectionArea(polygons(a, joins)[0], polygon)).toBeLessThan(1e-8)
})

test('acute, obtuse and mixed-size corners stay finite and disjoint', () => {
  for (const end of [
    { x: 4, z: 4 },
    { x: -4, z: 4 },
  ]) {
    const a = wall('a', { x: 0, z: 0 }, { x: 6, z: 0 }, { thickness: 0.3, height: 3.2 }),
      b = wall('b', { x: 0, z: 0 }, end, { thickness: 0.12, height: 2.5 }),
      joins = resolveWallJunctions([a, b]),
      [pa] = polygons(a, joins),
      [pb] = polygons(b, joins)
    expect(validPolygon(pa) && validPolygon(pb)).toBe(true)
    expect(intersectionArea(pa, pb)).toBeLessThan(1e-8)
  }
})

test('a three-wall fan gives every wall a valid mitred end', () => {
  const walls = [0, 120, 240].map((degrees, index) => {
    const angle = (degrees * Math.PI) / 180
    return wall(`w${index}`, { x: 0, z: 0 }, { x: Math.cos(angle) * 4, z: Math.sin(angle) * 4 })
  })
  const joins = resolveWallJunctions(walls)
  for (const w of walls) {
    const join = joins.get(w.id)!
    expect(join.start.kind).toBe('corner')
    if (join.start.kind === 'corner') expect(join.start.neighbours).toHaveLength(2)
    for (const polygon of polygons(w, joins)) expect(validPolygon(polygon)).toBe(true)
  }
})

test('reveal skins run to a joined end but keep their jamb band at a free end', () => {
  const a = wall('a', { x: 0, z: 0 }, { x: 6, z: 0 }),
    b = wall('b', { x: 0, z: 0 }, { x: 0, z: 6 }),
    joins = resolveWallJunctions([a, b]),
    pieces = wallPrismPieces(a, [solid], joins.get(a.id), true),
    skins = pieces.filter((piece) => piece.kind === 'skin')
  expect(pieces.filter((piece) => piece.kind === 'core')).toHaveLength(1)
  expect(skins).toHaveLength(2)
  for (const skin of skins) expect(Math.max(...skin.polygon.map((p) => p.x))).toBeCloseTo(5.94, 6)
  const points = skins.flatMap((skin) => skin.polygon)
  expect(points.some((p) => Math.abs(p.x - 0.1) < 1e-8 && Math.abs(p.z - 0.1) < 1e-8)).toBe(true)
  expect(points.some((p) => Math.abs(p.x + 0.1) < 1e-8 && Math.abs(p.z + 0.1) < 1e-8)).toBe(true)
})

test('opening solids and crossing cuts compose without degenerate prisms', () => {
  const a = wall('a', { x: -4, z: 0 }, { x: 4, z: 0 }, { kind: 'exterior' }),
    b = wall('b', { x: 0, z: -4 }, { x: 0, z: 4 }, { kind: 'interior' }),
    joins = resolveWallJunctions([a, b]),
    pieces = wallPrismPieces(
      b,
      [
        { start: 0, end: 3, bottom: 0, top: 2.7 },
        { start: 3, end: 5, bottom: 1, top: 2.7 },
        { start: 5, end: 8, bottom: 0, top: 2.7 },
      ],
      joins.get(b.id),
      false,
    )
  expect(pieces.length).toBeGreaterThan(3)
  for (const piece of pieces) {
    expect(validPolygon(piece.polygon)).toBe(true)
    const geometry = wallPrismGeometry(b, piece),
      positions = geometry.getAttribute('position')
    expect([...positions.array].every(Number.isFinite)).toBe(true)
    expect(geometry.boundingBox!.max.y - geometry.boundingBox!.min.y).toBeCloseTo(piece.top - piece.bottom, 6)
    geometry.dispose()
  }
})

test('a solid clipped inside a junction span keeps ordinary free caps', () => {
  const w = wall('a', { x: 0, z: 0 }, { x: 6, z: 0 }),
    spans = solidSpans(w, { start: 1, end: 2, bottom: 0, top: 2.7 }, undefined)
  expect(spans).toHaveLength(1)
  expect(spans[0].startCap.joined).toBe(false)
  expect(spans[0].startCap.left).toEqual({ x: 1, z: 0.1 })
})
