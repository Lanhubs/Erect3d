import { createHash } from 'node:crypto'
import { expect, test } from 'bun:test'
import { classifyDrawing } from '../src/modules/cad/classify'
import { describe } from '../src/modules/cad/dxf-geometry'
import { parseDxf } from '../src/modules/cad/dxf-read'
import { placeEntities } from '../src/modules/cad/dxf-transform'
import { dxfToRaster } from '../src/modules/cad/render'
import { manifestBounds, maxVectorPoints, vectorManifest } from '../src/modules/cad/vector-manifest'
import { dxfDocument, entity, groups, section, type Group } from './dxf-builder'
import { dxfPlanFixture } from './dxf-fixture'

const limits = { maxBytes: 32_000_000, maxEntities: 200_000, timeoutMs: 60_000 }

// The raster must not drift while the vector path is built beside it. This hash was taken from the
// implementation that predates the vector work; a change to it is a change to what the reader sees.
const goldenPng = '460db94012d0856716c9cda62a97827643294643beedd8ba5aa756f9ddef7c85'

const manifestOf = (text: string) => {
  const model = parseDxf(text, limits.maxEntities)
  const entities = describe(placeEntities(model, limits.maxEntities))
  const layers = [...new Set(entities.map((entity) => entity.layer).filter(Boolean))]
  return classifyDrawing(entities, { header: model.header, layers }).manifests[0]
}

test('the raster is byte-identical to the implementation that predates the vector path', async () => {
  const result = await dxfToRaster(dxfPlanFixture, limits)
  expect(createHash('sha256').update(result.png).digest('hex')).toBe(goldenPng)
  expect(result.width).toBe(3000)
  expect(result.height).toBe(2016)
})

test('a drawing produces a manifest that satisfies the contract', () => {
  const manifest = manifestOf(dxfPlanFixture)
  expect(vectorManifest.safeParse(manifest).success).toBe(true)
  expect(manifest.version).toBe(1)
  expect(manifest.page).toBe(1)
  expect(manifest.pages).toBe(1)
  expect(manifest.units).toBe('mm')
  expect(manifest.unitsOrigin).toBe('header')
  expect(manifest.metresPerUnit).toBe(0.001)
})

test('every classified element carries a case, an id and the evidence that produced it', () => {
  const manifest = manifestOf(dxfPlanFixture)
  const groups = [manifest.walls, manifest.openings, manifest.rooms, manifest.elements]
  const ids = new Set<string>()
  for (const group of groups) {
    for (const item of group) {
      expect(item.case).toMatch(/^C\d+$/)
      expect(item.id).not.toBe('')
      expect(item.evidence.length).toBeGreaterThan(0)
      expect(ids.has(item.id)).toBe(false)
      ids.add(item.id)
    }
  }
})

test('the ambiguity ledger records the readings the evidence allowed', () => {
  const manifest = manifestOf(dxfPlanFixture)
  expect(manifest.ambiguities.length).toBeGreaterThan(0)
  for (const ambiguity of manifest.ambiguities) {
    expect(ambiguity.question.length).toBeGreaterThan(0)
    expect(ambiguity.options.length).toBeGreaterThan(1)
    expect(ambiguity.options).toContain(ambiguity.chosen)
    expect(ambiguity.evidence.length).toBeGreaterThan(0)
    expect(ambiguity.confidence).toBeGreaterThan(0)
    expect(ambiguity.confidence).toBeLessThanOrEqual(1)
  }
})

test('the manifest refuses a collection that passes its cap', () => {
  const manifest = manifestOf(dxfPlanFixture)
  const walls = Array.from({ length: 1201 }, (_, index) => ({
    ...manifest.walls[0],
    id: `vx_w_${index + 1}`,
  }))
  const over = { ...manifest, walls }
  expect(vectorManifest.safeParse(over).success).toBe(false)
  expect(vectorManifest.safeParse({ ...manifest, walls: walls.slice(0, 1200) }).success).toBe(true)
})

// A curve drawn with many bulged vertices tessellates into far more points than one shape may
// carry, so the manifest samples it down instead of refusing the drawing.
const denseCurve = (count: number): Group[] => {
  const items: Group[] = [
    [8, 'FURN'],
    [90, count],
    [70, 1],
  ]
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2
    items.push([10, 4000 + 100 * Math.cos(angle)], [20, 2000 + 100 * Math.sin(angle)], [42, 0.5])
  }
  return items
}

test('a drawing too dense for one shape still produces a manifest the contract accepts', () => {
  const dense = dxfDocument([
    section(
      'HEADER',
      groups([
        [9, '$ACADVER'],
        [1, 'AC1015'],
        [9, '$INSUNITS'],
        [70, 4],
      ]),
    ),
    section('ENTITIES', entity('LWPOLYLINE', denseCurve(40))),
  ])
  const manifest = manifestOf(dense)
  expect(vectorManifest.safeParse(manifest).success).toBe(true)
  const shapes = [...manifest.walls, ...manifest.rooms, ...manifest.elements]
  expect(shapes.length).toBeGreaterThan(0)
  for (const shape of shapes) expect(shape.points.length).toBeLessThanOrEqual(maxVectorPoints)
})

const line = (y: number, from: number, to: number) =>
  entity('LINE', [
    [8, 'WALLS'],
    [10, from],
    [20, y],
    [11, to],
    [21, y],
  ])

// A glazing pair inside a pair that is inside the wall: the window's first host is a band that
// never becomes a wall, so the window has to follow the band up to the wall that carries it.
const chainedBands = dxfDocument([
  section('ENTITIES', [
    ...line(106, 400, 600),
    ...line(112, 400, 600),
    ...line(104, 300, 700),
    ...line(114, 300, 700),
    ...line(100, 0, 1000),
    ...line(120, 0, 1000),
  ]),
])

test('a window inside a band inside a wall is hung on the wall that carries it', () => {
  const manifest = manifestOf(chainedBands)
  expect(manifest.openings.length).toBe(2)
  const walls = new Set(manifest.walls.map((wall) => wall.id))
  for (const opening of manifest.openings) {
    expect(opening.wallId).not.toBe('')
    expect(walls.has(opening.wallId)).toBe(true)
  }
})

const swing = (centre: number) =>
  entity('ARC', [
    [8, 'WALLS'],
    [10, centre + 20],
    [20, 0],
    [40, 20],
    [50, 180],
    [51, 0],
  ])

const manyOpenings = dxfDocument([
  section('ENTITIES', [
    ...line(0, 0, 1000),
    ...Array.from({ length: 700 }, (_, index) => swing(index * 1.4 + 10)).flat(),
  ]),
])

test('a drawing with more openings than the manifest carries is read and the excess recorded', () => {
  const manifest = manifestOf(manyOpenings)
  expect(vectorManifest.safeParse(manifest).success).toBe(true)
  expect(manifest.openings.length).toBe(manifestBounds.openings)
  const note = manifest.ignored.find((entry) => entry.kind.includes('openings'))
  expect(note?.count).toBeGreaterThan(0)
  expect(note?.evidence).toContain('openings')
})
