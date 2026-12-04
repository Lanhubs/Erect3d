import { expect, test } from 'bun:test'
import { curvedWalls } from '../src/modules/cad/curved-walls'
import { arcPoints } from '../src/modules/cad/dxf-geometry'
import { nestedPairs, pairedBands } from '../src/modules/cad/paired-bands'
import { filledBands, mergeCollinear, segmentsOf, singleWalls } from '../src/modules/cad/wall-bands'
import { at, entity, rectangle, stroke } from './cad-entities'

const context = { extent: 10000 }
const lines = (...entities: Parameters<typeof segmentsOf>[0][]) =>
  mergeCollinear(entities.flatMap(segmentsOf))

test('C4: two strokes beside each other are one wall whose gap is its thickness', () => {
  const found = pairedBands(
    lines(stroke('WALLS', at(0, 0), at(10000, 0)), stroke('WALLS', at(0, 200), at(10000, 200))),
    context,
  )
  expect(found.pairs.length).toBe(1)
  const band = found.pairs[0].wall
  expect(band.case).toBe('C4')
  expect(band.thickness).toBe(200)
  expect(band.measured).toBe(true)
  expect(band.points).toEqual([at(0, 100), at(10000, 100)])
  expect(band.evidence).toBe('paired wall band, 200 units wide')
  expect(found.taken.size).toBe(2)
})

test('C4: two strokes too far apart are not one wall', () => {
  const found = pairedBands(
    lines(stroke('WALLS', at(0, 0), at(10000, 0)), stroke('WALLS', at(0, 900), at(10000, 900))),
    context,
  )
  expect(found.pairs.length).toBe(0)
})

test('C5: a lone long stroke is a wall whose thickness is inferred', () => {
  const walls = singleWalls(lines(stroke('WALLS', at(0, 0), at(10000, 0))), context)
  expect(walls.length).toBe(1)
  expect(walls[0].case).toBe('C5')
  expect(walls[0].measured).toBe(false)
  expect(walls[0].evidence).toBe('single stroke wall, thickness inferred')
  expect(walls[0].confidence).toBe(0.6)
})

test('C5: a stroke on a layer that says nothing admits the guess', () => {
  const walls = singleWalls(lines(stroke('0', at(0, 0), at(10000, 0))), context)
  expect(walls[0].evidence).toBe('single stroke wall on an unlabelled layer, thickness inferred')
  expect(walls[0].confidence).toBe(0.4)
})

test('C5: a stroke too short to be a wall is not one', () => {
  expect(singleWalls(lines(stroke('WALLS', at(0, 0), at(900, 0))), context).length).toBe(0)
})

test('C6: a filled band is a wall with the width the drawing states', () => {
  const solid = entity({
    type: 'SOLID',
    layer: 'WALLS',
    closed: true,
    points: [at(0, 0), at(10000, 0), at(10000, 200), at(0, 200)],
  })
  const bands = filledBands([solid], context)
  expect(bands.length).toBe(1)
  const band = bands[0].wall
  expect(band.case).toBe('C6')
  expect(band.thickness).toBe(200)
  expect(band.points).toEqual([at(0, 100), at(10000, 100)])
  expect(band.evidence).toBe('filled wall band, 200 units wide')
  expect(band.measured).toBe(true)
})

test('C7: a closed footprint is a wall with the width the drawing states', () => {
  const bands = filledBands([rectangle('WALLS', 0, 0, 10000, 200)], context)
  expect(bands.length).toBe(1)
  expect(bands[0].wall.case).toBe('C7')
  expect(bands[0].wall.thickness).toBe(200)
  expect(bands[0].wall.evidence).toBe('closed wall footprint, 200 units wide')
  expect(bands[0].wall.confidence).toBe(0.7)
})

test('C7: a closed shape too deep to be a wall is not one', () => {
  expect(filledBands([rectangle('WALLS', 0, 0, 10000, 4000)], context).length).toBe(0)
})

test('C19: an arc on a wall layer keeps the curve it was drawn as', () => {
  const points = arcPoints(at(0, 0), 3000, 0, Math.PI / 2)
  const found = curvedWalls([entity({ type: 'ARC', layer: 'WALLS', curved: true, points })], 10000)
  expect(found.length).toBe(1)
  const wall = found[0].wall
  expect(wall.case).toBe('C19')
  expect(wall.curved).toBe(true)
  expect(wall.curve?.radius).toBeCloseTo(3000, 6)
  expect(wall.evidence).toBe('arc wall, r=3000 units')
})

test('C19: an arc on a layer that says nothing is not a wall', () => {
  const points = arcPoints(at(0, 0), 3000, 0, Math.PI / 2)
  const found = curvedWalls([entity({ type: 'ARC', layer: '0', curved: true, points })], 10000)
  expect(found.length).toBe(0)
})

test('a pair of lines inside a band is held apart from the wall that holds it', () => {
  const found = pairedBands(
    lines(
      stroke('WALLS', at(0, 0), at(10000, 0)),
      stroke('WALLS', at(0, 200), at(10000, 200)),
      stroke('WALLS', at(4000, 50), at(5500, 50)),
      stroke('WALLS', at(4000, 100), at(5500, 100)),
    ),
    context,
  )
  expect(found.pairs.length).toBe(2)
  const nested = nestedPairs(found.pairs)
  expect(nested.size).toBe(1)
  expect(nested.get(1)).toBe(0)
})

// A drawing that states thousands of pairs must not be read by holding every pair against every
// other one, which takes minutes rather than the seconds a conversion may take.
test('thousands of bands are matched to the band that holds them in time to convert', () => {
  const pairs = Array.from({ length: 12000 }, (_, index) => ({
    wall: {
      id: `vx_w_${index + 1}`,
      case: 'C4',
      points: [at(index * 3, 0), at(index * 3 + 2, 0)],
      thickness: 20,
      closed: false,
      evidence: 'paired wall band, 20 units wide',
      confidence: 0.8,
      curved: false,
      measured: true,
    },
  }))
  const nested = nestedPairs(pairs)
  expect(nested.size).toBe(0)
}, 5000)
