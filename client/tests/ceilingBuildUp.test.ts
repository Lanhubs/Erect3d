import { expect, test } from 'bun:test'
import type { Room } from '../src/domain/types'
import { CEILING_THICKNESS, ceilingGeometry } from '../src/rendering/ceilingGeometry'
import { ceilingPlan } from '../src/geometry/ceilings'
import { blankLevel, newSlab } from '../src/domain/levels'

const room: Room = {
  id: 'lounge',
  name: 'Lounge',
  material: 'concrete',
  polygon: [
    { x: 0, z: 0 },
    { x: 6, z: 0 },
    { x: 6, z: 5 },
    { x: 0, z: 5 },
  ],
}

test('the ceiling build-up hangs below its structural datum without a floating lid', () => {
  const geometry = ceilingGeometry(room, [], 3.15),
    box = geometry.boundingBox!
  expect(CEILING_THICKNESS).toBe(0.08)
  expect(box.max.y).toBeCloseTo(3.15, 6)
  expect(box.min.y).toBeCloseTo(3.15 - CEILING_THICKNESS, 6)
  geometry.dispose()
})

test('ceiling geometry seats on the actual upper slab underside', () => {
  const lower = blankLevel('Ground', 0, 3.4),
    upper = blankLevel('First', 3.4, 3.4)
  lower.rooms = [room]
  lower.walls = room.polygon.map((start, index) => ({
    id: `wall-${index}`,
    start,
    end: room.polygon[(index + 1) % room.polygon.length],
    height: 3.4,
    thickness: 0.2,
    material: 'plaster',
  }))
  upper.slabThickness = 0.25
  upper.slabs = [newSlab(room.polygon, upper.slabThickness)]
  const [panel] = ceilingPlan(lower, [lower, upper]),
    geometry = ceilingGeometry(panel.room, panel.openings, panel.height),
    box = geometry.boundingBox!
  expect(box.max.y).toBeCloseTo(upper.elevation - upper.slabThickness, 6)
  expect(box.max.y).toBeLessThanOrEqual(lower.walls[0].height)
  geometry.dispose()
})
