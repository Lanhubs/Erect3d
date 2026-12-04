import { expect, test } from 'bun:test'
import { gapOpenings } from '../src/modules/cad/opening-gaps'
import {
  bandWindows,
  blockOpenings,
  nestedWindows,
  swingOpenings,
  windowOpenings,
} from '../src/modules/cad/openings'
import { nestedPairs, pairedBands } from '../src/modules/cad/paired-bands'
import { segmentsOf } from '../src/modules/cad/wall-bands'
import { at, entity, stroke, wall } from './cad-entities'

const extent = 10000
const host = wall({ id: 'vx_w_1', points: [at(0, 0), at(10000, 0)], thickness: 200 })
const context = { extent, walls: [host] }

test('C8: a swing whose ends rest on a wall is the door that opens in it', () => {
  const swing = entity({
    type: 'ARC',
    layer: 'WALLS',
    curved: true,
    points: [at(5000, 0), at(5450, 175), at(5900, 0)],
  })
  const found = swingOpenings([swing], context)
  expect(found.openings.length).toBe(1)
  const door = found.openings[0]
  expect(door.case).toBe('C8')
  expect(door.kind).toBe('door')
  expect(door.wallId).toBe('vx_w_1')
  expect(door.at).toEqual(at(5000, 0))
  expect(door.width).toBe(900)
  expect(door.height).toBe(2.1)
  expect(door.sill).toBe(0)
  expect(door.axis).toBe('x')
  expect(door.evidence).toBe('door swing, radius 666 units')
})

test('C8: a swing that reaches no wall is not a door', () => {
  const swing = entity({
    type: 'ARC',
    layer: 'WALLS',
    curved: true,
    points: [at(5000, 3000), at(5450, 3175), at(5900, 3000)],
  })
  const found = swingOpenings([swing], context)
  expect(found.openings.length).toBe(0)
  expect(found.unattached.length).toBe(1)
})

test('C9: a block that names a door opens the wall it stands against', () => {
  const block = entity({
    layer: 'DOORS',
    blockName: 'DOOR-01',
    points: [at(4900, -100), at(5100, -100), at(5100, 100), at(4900, 100)],
  })
  const openings = blockOpenings([block], context)
  expect(openings.length).toBe(1)
  const door = openings[0]
  expect(door.case).toBe('C9')
  expect(door.kind).toBe('door')
  expect(door.wallId).toBe('vx_w_1')
  expect(door.at).toEqual(at(5000, 0))
  expect(door.width).toBe(200)
  expect(door.axis).toBe('x')
  expect(door.evidence).toBe('door block DOOR-01')
})

test('C9: a block that names a window is a window, read at its sill', () => {
  const block = entity({
    layer: 'WINDOWS',
    blockName: 'WINDOW-2',
    points: [at(4900, 0), at(5100, 0)],
  })
  const openings = blockOpenings([block], context)
  expect(openings.length).toBe(1)
  expect(openings[0].kind).toBe('window')
  expect(openings[0].sill).toBe(0.9)
  expect(openings[0].height).toBe(1.4)
})

test('C10: two walls that stop short of each other leave a door in the gap', () => {
  const first = wall({ id: 'vx_w_1', points: [at(0, 0), at(5000, 0)], measured: false }),
    second = wall({ id: 'vx_w_2', points: [at(5900, 0), at(10000, 0)], measured: false })
  const openings = gapOpenings([first, second], { extent, walls: [first, second] })
  expect(openings.length).toBe(1)
  const door = openings[0]
  expect(door.case).toBe('C10')
  expect(door.wallId).toBe('vx_w_1')
  expect(door.at).toEqual(at(5450, 0))
  expect(door.width).toBe(900)
  expect(door.axis).toBe('x')
  expect(door.evidence).toBe('wall gap 900 units')
})

test('C10: a gap too wide to be a door is not an opening', () => {
  const first = wall({ id: 'vx_w_1', points: [at(0, 0), at(5000, 0)], measured: false }),
    second = wall({ id: 'vx_w_2', points: [at(7000, 0), at(10000, 0)], measured: false })
  expect(gapOpenings([first, second], { extent, walls: [first, second] }).length).toBe(0)
})

test('C11: a line drawn inside a band is a window in that band', () => {
  const band = wall({ id: 'vx_w_1', points: [at(0, 100), at(10000, 100)], thickness: 200 })
  const line = segmentsOf(stroke('WALLS', at(4000, 50), at(5500, 50)))[0]
  const found = bandWindows([line], [band], { extent, walls: [band] })
  expect(found.windows.length).toBe(1)
  expect(found.inside.length).toBe(1)
  const openings = windowOpenings(found.windows)
  expect(openings[0].case).toBe('C11')
  expect(openings[0].kind).toBe('window')
  expect(openings[0].wallId).toBe('vx_w_1')
  expect(openings[0].width).toBe(1500)
  expect(openings[0].sill).toBe(0.9)
  expect(openings[0].axis).toBe('x')
})

test('C11: a pair of glazing lines inside a band is one window, not a second wall', () => {
  const found = pairedBands(
    [
      stroke('WALLS', at(0, 0), at(10000, 0)),
      stroke('WALLS', at(0, 200), at(10000, 200)),
      stroke('WALLS', at(4000, 50), at(5500, 50)),
      stroke('WALLS', at(4000, 100), at(5500, 100)),
    ].flatMap(segmentsOf),
    { extent },
  )
  found.pairs[0].wall.id = 'vx_w_1'
  const nested = nestedPairs(found.pairs)
  const openings = nestedWindows(found.pairs, nested)
  expect(openings.length).toBe(1)
  expect(openings[0].case).toBe('C11')
  expect(openings[0].wallId).toBe('vx_w_1')
  expect(openings[0].width).toBe(1500)
  expect(openings[0].evidence).toBe('window band 1500 units wide')
})
