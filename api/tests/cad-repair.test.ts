import { expect, test } from 'bun:test'
import { parseDxf } from '../src/modules/cad/dxf-read'
import { closePolylines } from '../src/modules/cad/dxf-repair'
import { dxfDocument, entity, section } from './dxf-builder'
import { dxfPlanFixture } from './dxf-fixture'

const limits = { maxBytes: 32_000_000, maxEntities: 200_000, timeoutMs: 60_000 }

// A polyline's vertices run until the entity is closed by a SEQEND, and the reader stops only
// there, so a drawing that leaves its polyline open is never finished being read.
const openPolyline = dxfDocument([
  section('ENTITIES', [
    ...entity('POLYLINE', [
      [8, 'WALLS'],
      [66, 1],
      [70, 1],
      [10, 0],
      [20, 0],
    ]),
  ]),
])

const verticesWithoutClose = dxfDocument([
  section('ENTITIES', [
    ...entity('POLYLINE', [
      [8, 'WALLS'],
      [66, 1],
      [70, 0],
    ]),
    ...entity('VERTEX', [
      [8, 'WALLS'],
      [10, 0],
      [20, 0],
    ]),
    ...entity('VERTEX', [
      [8, 'WALLS'],
      [10, 1000],
      [20, 0],
    ]),
  ]),
])

const closedPolyline = dxfDocument([
  section('ENTITIES', [
    ...entity('POLYLINE', [
      [8, 'WALLS'],
      [66, 1],
      [70, 1],
    ]),
    ...entity('SEQEND', []),
  ]),
])

test('a polyline the drawing leaves open is read instead of hanging', () => {
  const model = parseDxf(openPolyline, limits.maxEntities)
  expect(model.entities.length).toBe(1)
}, 5000)

test('a polyline whose vertices are never closed is read instead of hanging', () => {
  const model = parseDxf(verticesWithoutClose, limits.maxEntities)
  expect(model.entities.length).toBe(1)
}, 5000)

test('the closing SEQEND is placed where the reader expects it', () => {
  const repaired = closePolylines(openPolyline)
  expect(repaired).toContain('SEQEND')
  expect(repaired.indexOf('SEQEND')).toBeLessThan(repaired.indexOf('ENDSEC'))
  const closed = closePolylines(verticesWithoutClose)
  expect(closed.lastIndexOf('SEQEND')).toBeGreaterThan(closed.lastIndexOf('VERTEX'))
  expect(closed.indexOf('SEQEND')).toBeLessThan(closed.indexOf('ENDSEC'))
})

test('a drawing that closes its polylines is left exactly as it was', () => {
  expect(closePolylines(closedPolyline)).toBe(closedPolyline)
  expect(closePolylines(dxfPlanFixture)).toBe(dxfPlanFixture)
})
