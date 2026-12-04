import { expect, test } from 'bun:test'
import { applyFinishes } from '../src/modules/plan-analysis/finishes'
import { footprintShape, defaultRoofFor } from '../src/modules/plan-analysis/roof-default'
import type { Intelligence } from '../src/contracts/analysis'
import type { Project } from '../src/contracts/project'
import type { Level } from '../../client/src/domain/types'

const level = (): Level => ({
  id: 'level-1',
  name: 'Ground floor',
  elevation: 0,
  slabThickness: 0.2,
  floorToFloorHeight: 3,
  walls: [
    {
      id: 'wall-outer',
      start: { x: 0, z: 0 },
      end: { x: 8, z: 0 },
      thickness: 0.3,
      height: 3,
      material: 'plaster',
      kind: 'exterior',
    },
    {
      id: 'wall-inner',
      start: { x: 4, z: 0 },
      end: { x: 4, z: 5 },
      thickness: 0.12,
      height: 3,
      material: 'plaster',
      kind: 'partition',
    },
    {
      id: 'wall-side',
      start: { x: 8, z: 0 },
      end: { x: 8, z: 5 },
      thickness: 0.3,
      height: 3,
      material: 'plaster',
      kind: 'exterior',
    },
  ],
  doors: [],
  windows: [],
  rooms: [
    {
      id: 'room-kitchen',
      name: 'Kitchen',
      polygon: [
        { x: 0, z: 0 },
        { x: 4, z: 0 },
        { x: 4, z: 4 },
        { x: 0, z: 4 },
      ],
      material: 'tile',
      category: 'kitchen',
    },
    {
      id: 'room-hall',
      name: 'Living room',
      polygon: [
        { x: 4, z: 0 },
        { x: 8, z: 0 },
        { x: 8, z: 4 },
        { x: 4, z: 4 },
      ],
      material: 'tile',
    },
  ],
  slabs: [],
})
const project = (): Project => ({
  id: 'project-1',
  name: 'House',
  modified: 0,
  units: 'm',
  sources: [],
  buildings: [{ id: 'building-1', name: 'House', levels: [level()] }],
})
const proposal = (understanding?: Intelligence['understanding']): Intelligence => ({
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  candidates: [],
  warnings: [],
  understanding,
})
test('a wall follows its kind and a room follows its function', () => {
  const document = project(),
    target = document.buildings[0].levels[0]
  applyFinishes(document, target, proposal({ buildingType: 'house' } as Intelligence['understanding']))
  expect(target.walls[0].material).toBe('brick')
  expect(target.walls[1].material).toBe('plaster')
  expect(target.walls[2].material).toBe('brick')
  expect(target.rooms[0].material).toBe('porcelain-tile')
  expect(target.rooms[1].material).toBe('oak')
})
test('a civic building reads as concrete outside and the user keeps a chosen material', () => {
  const document = project(),
    target = document.buildings[0].levels[0]
  document.interpretation = { 'wall-outer': { origin: 'user-selected', confirmedFields: ['material'] } }
  applyFinishes(document, target, proposal({ buildingType: 'office' } as Intelligence['understanding']))
  expect(target.walls[0].material).toBe('plaster')
  expect(target.walls[1].material).toBe('plaster')
  expect(target.walls[2].material).toBe('concrete')
})
test('each room carries a thin finish slab above the structural slab', () => {
  const document = project(),
    target = document.buildings[0].levels[0]
  applyFinishes(document, target, proposal())
  expect(target.slabs).toHaveLength(2)
  const finish = target.slabs![0]
  expect(finish.elevation).toBeCloseTo(0.205)
  expect(finish.thickness).toBe(0.005)
  expect(finish.finishMaterial).toBe('porcelain-tile')
  expect(finish.autoFromWalls).toBe(false)
})
test('the stated storey height becomes the level height and the default wall heights', () => {
  const document = project(),
    target = document.buildings[0].levels[0]
  applyFinishes(
    document,
    target,
    proposal({
      buildingType: 'house',
      levelHeights: [
        {
          level: 'Ground floor',
          heightMetres: 2.7,
          origin: 'inferred',
          evidence: 'Ordinary residential storey',
        },
      ],
    } as Intelligence['understanding']),
  )
  expect(target.floorToFloorHeight).toBe(2.7)
  expect(target.walls[0].height).toBe(2.5)
  expect(target.walls[1].height).toBe(2.5)
})
test('a wall the reading measured keeps its own height', () => {
  const document = project(),
    target = document.buildings[0].levels[0]
  target.walls[0].height = 2.4
  applyFinishes(
    document,
    target,
    proposal({
      buildingType: 'house',
      levelHeights: [{ level: 'level-1', heightMetres: 3.2, origin: 'detected', evidence: 'Section note' }],
    } as Intelligence['understanding']),
  )
  expect(target.walls[0].height).toBe(2.4)
  expect(target.walls[1].height).toBe(3)
})
test('an envelope that turns back on itself is recognised', () => {
  const straight = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 6 },
    { x: 0, z: 6 },
  ]
  expect(footprintShape(straight)).toEqual({ width: 10, depth: 6, reentrant: false })
  const lShape = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 4 },
    { x: 5, z: 4 },
    { x: 5, z: 8 },
    { x: 0, z: 8 },
  ]
  expect(footprintShape(lShape)).toEqual({ width: 10, depth: 8, reentrant: true })
  expect(defaultRoofFor('office').shape).toBe('hidden')
  expect(defaultRoofFor('house').shape).toBe('hip')
})
