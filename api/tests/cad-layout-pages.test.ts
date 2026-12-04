import { createHash } from 'node:crypto'
import { expect, test } from 'bun:test'
import { dxfToPages } from '../src/modules/cad/render'
import { vectorManifest } from '../src/modules/cad/vector-manifest'
import { CadFailure } from '../src/modules/cad/types'
import { dxfDocument, entity, groups, section, table, type Group } from './dxf-builder'

const limits = { maxBytes: 32_000_000, maxEntities: 200_000, timeoutMs: 60_000 }

const loop = (layer: string, points: [number, number][]): Group[] => [
  [8, layer],
  [90, points.length],
  [70, 1],
  ...points.flatMap(
    ([x, y]) =>
      [
        [10, x],
        [20, y],
      ] as Group[],
  ),
]

/** One plan on the sheet: an outline and two internal walls, four entities of its own. */
const plan = (left: number, bottom: number, width: number, height: number) => [
  ...entity(
    'LWPOLYLINE',
    loop('WALLS', [
      [left, bottom],
      [left + width, bottom],
      [left + width, bottom + height],
      [left, bottom + height],
    ]),
  ),
  ...entity('LINE', [
    [8, 'WALLS'],
    [10, left + width / 3],
    [20, bottom],
    [11, left + width / 3],
    [21, bottom + height],
  ]),
  ...entity('LINE', [
    [8, 'WALLS'],
    [10, left + (width * 2) / 3],
    [20, bottom],
    [11, left + (width * 2) / 3],
    [21, bottom + height],
  ]),
  ...entity('LINE', [
    [8, 'WALLS'],
    [10, left],
    [20, bottom + height / 2],
    [11, left + width],
    [21, bottom + height / 2],
  ]),
]

// A sheet that holds three plans side by side, each far enough from the others to stay its own.
const threePlanSheet = dxfDocument([
  section(
    'HEADER',
    groups([
      [9, '$ACADVER'],
      [1, 'AC1015'],
      [9, '$INSUNITS'],
      [70, 4],
    ]),
  ),
  section('TABLES', [
    ...table('LAYER', [
      [
        '0',
        'LAYER',
        ...groups([
          [2, 'WALLS'],
          [70, 0],
          [62, 7],
        ]),
      ],
    ]),
  ]),
  section('ENTITIES', [
    ...plan(0, 0, 6000, 4000),
    ...plan(12000, 0, 5000, 3500),
    ...plan(24000, 0, 7000, 4500),
  ]),
])

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

test('C20: a sheet with three plans becomes three pages, each with its own raster and manifest', async () => {
  const drawing = await dxfToPages(threePlanSheet, limits)
  expect(drawing.layoutCount).toBe(3)
  expect(drawing.pages.length).toBe(3)
  expect(drawing.pages.map((page) => page.index)).toEqual([1, 2, 3])
  const rasters = new Set(drawing.pages.map((page) => hash(page.png)))
  expect(rasters.size).toBe(3)
  for (const page of drawing.pages) {
    expect(page.width).toBeGreaterThan(0)
    expect(page.height).toBeGreaterThan(0)
    expect(page.manifest).not.toBeNull()
    expect(vectorManifest.safeParse(page.manifest).success).toBe(true)
    expect(page.manifest?.page).toBe(page.index)
    expect(page.manifest?.pages).toBe(3)
  }
})

test('C20: every page reads its own walls rather than the walls of the sheet', async () => {
  const drawing = await dxfToPages(threePlanSheet, limits)
  const counts = drawing.pages.map((page) => page.manifest?.walls.length ?? 0)
  expect(counts.every((count) => count > 0)).toBe(true)
  for (const page of drawing.pages) {
    for (const wall of page.manifest?.walls ?? []) {
      for (const point of wall.points) {
        expect(point.x).toBeGreaterThanOrEqual(0)
        expect(point.x).toBeLessThanOrEqual(1)
        expect(point.y).toBeGreaterThanOrEqual(0)
        expect(point.y).toBeLessThanOrEqual(1)
      }
    }
  }
})

test('C20: one plan can be read on its own, and a plan that is not there is named', async () => {
  const drawing = await dxfToPages(threePlanSheet, limits, 2)
  expect(drawing.pages.length).toBe(1)
  expect(drawing.pages[0].index).toBe(2)
  expect(drawing.pages[0].manifest?.page).toBe(2)
  await expect(dxfToPages(threePlanSheet, limits, 9)).rejects.toThrow(CadFailure)
})
