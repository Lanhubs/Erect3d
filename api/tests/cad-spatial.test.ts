import { expect, test } from 'bun:test'
import { groupNear } from '../src/modules/cad/spatial'

type Box = { minX: number; minY: number; maxX: number; maxY: number }

/** Two boxes lie near one another when the gap between them is no wider than the margin. */
const near = (one: Box, other: Box, margin: number) =>
  one.minX - margin <= other.maxX &&
  other.minX - margin <= one.maxX &&
  one.minY - margin <= other.maxY &&
  other.minY - margin <= one.maxY

/** The groups a search through every pair finds, which the indexed search must match. */
const pairwise = (boxes: (Box | null)[], margin: number) => {
  const parent = boxes.map((_, index) => index)
  const find = (index: number): number => {
    let root = index
    while (parent[root] !== root) root = parent[root]
    parent[index] = root
    return root
  }
  const union = (left: number, right: number) => {
    const a = find(left),
      b = find(right)
    if (a !== b) parent[b] = a
  }
  boxes.forEach((box, index) => {
    if (!box) return
    boxes.forEach((other, otherIndex) => {
      if (otherIndex <= index) return
      const neighbour = boxes[otherIndex]
      if (neighbour && near(box, neighbour, margin)) union(index, otherIndex)
    })
  })
  return boxes.map((_, index) => find(index))
}

/** The groups as the sets of the entities they hold, so two searches can be compared. */
const groupsOf = (roots: number[]) => {
  const byRoot = new Map<number, number[]>()
  roots.forEach((root, index) => {
    const list = byRoot.get(root) || []
    list.push(index)
    byRoot.set(root, list)
  })
  return [...byRoot.values()].map((list) => list.join(',')).sort()
}

let seed = 24681357
const random = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return seed / 0x7fffffff
}

test('the indexed search finds the same groups as a search through every pair', () => {
  for (let round = 0; round < 300; round++) {
    const count = 1 + Math.floor(random() * 40)
    const boxes: (Box | null)[] = []
    for (let index = 0; index < count; index++) {
      if (random() < 0.1) {
        boxes.push(null)
        continue
      }
      const x = random() * 200,
        y = random() * 200,
        w = random() * 20,
        h = random() * 20
      boxes.push({ minX: x, minY: y, maxX: x + w, maxY: y + h })
    }
    const margin = random() * 8
    expect(groupsOf(groupNear(boxes, margin))).toEqual(groupsOf(pairwise(boxes, margin)))
  }
})

test('two boxes that touch lie near one another even where the cells of the grid end', () => {
  // A hundred unit boxes on a ten by ten lattice: the cell of the grid is exactly one unit, so
  // every box ends on a cell edge and the boxes that touch share nothing but that edge.
  const boxes: (Box | null)[] = []
  for (let index = 0; index < 100; index++) {
    const x = index % 10,
      y = Math.floor(index / 10)
    boxes.push({ minX: x, minY: y, maxX: x + 1, maxY: y + 1 })
  }
  expect(groupsOf(groupNear(boxes, 0))).toEqual(groupsOf(pairwise(boxes, 0)))
  expect(new Set(groupNear(boxes, 0)).size).toBe(1)
})

test('boxes that lie far apart stay in groups of their own', () => {
  const boxes: (Box | null)[] = [
    { minX: 0, minY: 0, maxX: 10, maxY: 10 },
    { minX: 500, minY: 0, maxX: 510, maxY: 10 },
    { minX: 1000, minY: 0, maxX: 1010, maxY: 10 },
  ]
  expect(new Set(groupNear(boxes, 1)).size).toBe(3)
})

test('a sheet of many entities is grouped in time rather than by comparing every pair', () => {
  const boxes: (Box | null)[] = []
  for (let index = 0; index < 20000; index++) {
    const x = (index % 200) * 10,
      y = Math.floor(index / 200) * 10
    boxes.push({ minX: x, minY: y, maxX: x + 5, maxY: y + 5 })
  }
  const started = performance.now()
  // The gap between the boxes is five units, so a margin of six holds them all together.
  const roots = groupNear(boxes, 6)
  const elapsed = performance.now() - started
  expect(new Set(roots).size).toBe(1)
  expect(elapsed).toBeLessThan(2000)
})
