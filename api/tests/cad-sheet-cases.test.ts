import { expect, test } from 'bun:test'
import { classifyDrawing } from '../src/modules/cad/classify'
import type { CadEntity } from '../src/modules/cad/dxf-geometry'
import { columnShapes, furniture, stairBlocks, stairs } from '../src/modules/cad/elements'
import { describe } from '../src/modules/cad/dxf-geometry'
import type { DxfModel } from '../src/modules/cad/dxf-read'
import { blockDepth, placeEntities } from '../src/modules/cad/dxf-transform'
import { ignoreSheetContent, projectSolids, threeDimensional } from '../src/modules/cad/ignore'
import { normalisedLayers } from '../src/modules/cad/layer-roles'
import { assertAsciiDxf } from '../src/modules/cad/signature'
import type { CadPoint } from '../src/modules/cad/types'
import { segmentsOf } from '../src/modules/cad/wall-bands'
import { at, entity, rectangle, stroke } from './cad-entities'

/** A solid drawn with an extrusion that lifts it out of the plan. */
const solid = (points: CadPoint[]) =>
  ({ ...entity({ layer: '0', points }), extrusionDirection: { z: 0.5 } }) as CadEntity

test('C15: the title block, the dimensions and the annotation leave the model but stay on the record', () => {
  const plan = rectangle('WALL', 0, 0, 10000, 8000)
  const result = ignoreSheetContent(
    [
      plan,
      entity({ layer: '0', points: [at(0, 0)], blockName: 'TITLE-BLOCK' }),
      stroke('DIMENSIONS', at(0, 0), at(1000, 0)),
      stroke('NOTES', at(0, 0), at(500, 500)),
      stroke('WALL', at(0, 8000), at(10000, 8000)),
    ],
    { minX: 0, minY: 0, maxX: 10000, maxY: 8000 },
  )
  expect(result.kept.length).toBe(2)
  const kinds = result.ignored.map((entry) => entry.kind)
  expect(kinds).toContain('title block')
  expect(kinds).toContain('dimensions')
  expect(kinds).toContain('annotation')
  for (const entry of result.ignored) expect(entry.count).toBeGreaterThan(0)
})

test('C15: geometry that lies outside the drawn plan is not part of the building', () => {
  const result = ignoreSheetContent([stroke('WALL', at(90000, 90000), at(91000, 90000))], {
    minX: 0,
    minY: 0,
    maxX: 10000,
    maxY: 8000,
  })
  expect(result.kept.length).toBe(0)
  expect(result.ignored[0].kind).toBe('outside the plan')
})

test('C16: a named block or a furniture layer is furniture, never a wall', () => {
  const block = furniture([entity({ layer: '0', points: [at(0, 0), at(900, 600)], blockName: 'SOFA-01' })])
  expect(block.length).toBe(1)
  expect(block[0].kind).toBe('furniture')
  expect(block[0].evidence).toBe('furniture block SOFA-01')
  const layer = furniture([entity({ layer: 'FURNITURE', points: [at(0, 0), at(900, 600)] })])
  expect(layer[0].evidence).toBe('furniture layer')
  expect(layer[0].confidence).toBeLessThan(block[0].confidence)
})

test('C17: a small closed shape on a column layer is a column, a large one is not', () => {
  const small = rectangle('COLUMNS', 1000, 1000, 300, 300)
  const large = rectangle('COLUMNS', 1000, 1000, 8000, 8000)
  const columns = columnShapes([small, large], 10000, 10000 * 8000)
  expect(columns.length).toBe(1)
  expect(columns[0].element.kind).toBe('column')
  expect(columns[0].element.case).toBe('C17')
  expect(columns[0].element.evidence).toContain('column footprint 300')
  expect(columns[0].element.confidence).toBe(0.85)
})

test('C18: a run of evenly stepped treads is a stair', () => {
  const treads = Array.from({ length: 7 }, (_, index) =>
    stroke('STAIR', at(0, index * 280), at(1000, index * 280)),
  )
  const found = stairs(treads.flatMap(segmentsOf), 8000)
  expect(found.length).toBe(1)
  expect(found[0].kind).toBe('stair')
  expect(found[0].evidence).toBe('stair treads x7')
})

test('C18: parallel lines that do not step evenly are not a stair', () => {
  const uneven = [0, 280, 560, 900, 1180, 4000].map((offset) =>
    stroke('HATCH', at(0, offset), at(1000, offset)),
  )
  expect(stairs(uneven.flatMap(segmentsOf), 8000).length).toBe(0)
})

test('C18: a block that names a stair is a stair whatever shape it draws', () => {
  const found = stairBlocks([entity({ layer: '0', points: [at(0, 0), at(1000, 0)], blockName: 'STAIR-A' })])
  expect(found.length).toBe(1)
  expect(found[0].evidence).toBe('stair block STAIR-A')
  expect(
    stairBlocks([entity({ layer: '0', points: [at(0, 0), at(1000, 0)], blockName: 'SOFA-01' })]).length,
  ).toBe(0)
})

const nestedModel = {
  header: {},
  layers: {},
  blocks: {
    OUTER: {
      name: 'OUTER',
      entities: [{ type: 'INSERT', name: 'INNER', position: { x: 1000, y: 0 } }],
    },
    INNER: {
      name: 'INNER',
      entities: [
        {
          type: 'LINE',
          layer: 'WALL',
          vertices: [
            { x: 0, y: 0 },
            { x: 500, y: 0 },
          ],
        },
      ],
    },
  },
  entities: [{ type: 'INSERT', name: 'OUTER', position: { x: 0, y: 0 } }],
} as unknown as DxfModel

test('C21: a block inside a block is expanded to the place it actually sits', () => {
  const placed = placeEntities(nestedModel, 100)
  expect(placed.length).toBe(1)
  expect(placed[0].depth).toBe(2)
  expect(blockDepth(placed)).toBe(2)
  const drawn = describe(placed)
  expect(drawn[0].points[0]).toEqual({ x: 1000, y: 0 })
  expect(drawn[0].points[1]).toEqual({ x: 1500, y: 0 })
})

test('C21: a block that contains itself stops instead of unfolding for ever', () => {
  const loop = {
    header: {},
    layers: {},
    blocks: { LOOP: { name: 'LOOP', entities: [{ type: 'INSERT', name: 'LOOP' }] } },
    entities: [{ type: 'INSERT', name: 'LOOP' }],
  } as unknown as DxfModel
  expect(placeEntities(loop, 100).length).toBe(0)
})

test('C22: a binary DXF is named, not read as text', () => {
  const binary = new Uint8Array([...new TextEncoder().encode('AutoCAD Binary DXF\r\n'), 0, 1, 2])
  expect(() => assertAsciiDxf(binary)).toThrow(/Binary DXF is not supported/)
  try {
    assertAsciiDxf(binary)
  } catch (error) {
    expect((error as { code: string }).code).toBe('BINARY_DXF_UNSUPPORTED')
  }
})

test('C23: a drawing whose layers lost their names says so', () => {
  expect(normalisedLayers(['0', '1', '2'])).toBe(true)
  expect(normalisedLayers(['WALL', 'DOOR'])).toBe(false)
  const entities = [
    rectangle('0', 0, 0, 10000, 8000),
    stroke('1', at(0, 0), at(10000, 0)),
    stroke('2', at(0, 8000), at(10000, 8000)),
    stroke('0', at(0, 0), at(0, 8000)),
  ]
  const manifest = classifyDrawing(entities, { header: {}, layers: ['0', '1', '2'] }).manifests[0]
  expect(manifest.warnings).toContain('layers-normalized')
})

test('C24: a solid lifted out of the plan is projected back down', () => {
  const lifted = solid([at(0, 0), at(1000, 0), at(1000, 1000), at(0, 1000)])
  expect(threeDimensional(lifted)).toBe(true)
  expect(threeDimensional(entity({ layer: '0', points: [at(0, 0)] }))).toBe(false)
  const ignored: { kind: string; count: number; evidence: string }[] = []
  const projected = projectSolids([lifted], ignored)
  expect(projected[0].type).toBe('SOLID')
  expect(ignored.length).toBe(0)
})

test('C24: a solid with no plan footprint is reported rather than guessed', () => {
  const ignored: { kind: string; count: number; evidence: string }[] = []
  const projected = projectSolids([solid([at(0, 0)])], ignored)
  expect(projected.length).toBe(0)
  expect(ignored[0].kind).toBe('3D solid')
})
