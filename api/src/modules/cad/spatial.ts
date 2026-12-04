export type Box = { minX: number; minY: number; maxX: number; maxY: number }

/** A box that covers more cells than this is compared with everything instead. */
const maximumCells = 256

class Groups {
  private readonly parent: number[]
  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, index) => index)
  }
  find(index: number): number {
    let root = index
    while (this.parent[root] !== root) root = this.parent[root]
    this.parent[index] = root
    return root
  }
  union(left: number, right: number) {
    const a = this.find(left),
      b = this.find(right)
    if (a !== b) this.parent[b] = a
  }
}

/** Two boxes lie near one another when the gap between them is no wider than the margin. */
const near = (one: Box, other: Box, margin: number) =>
  one.minX - margin <= other.maxX &&
  other.minX - margin <= one.maxX &&
  one.minY - margin <= other.maxY &&
  other.minY - margin <= one.maxY

/** A box grown by half the margin on every side, which is what puts two boxes in one cell. */
const grow = (box: Box, by: number): Box => ({
  minX: box.minX - by,
  minY: box.minY - by,
  maxX: box.maxX + by,
  maxY: box.maxY + by,
})

/** The cells a box touches, which is where the boxes near it are looked for. */
const cellRange = (box: Box, size: number) => ({
  x0: Math.floor(box.minX / size),
  x1: Math.floor(box.maxX / size),
  y0: Math.floor(box.minY / size),
  y1: Math.floor(box.maxY / size),
})

/**
 * The groups of the boxes that lie near one another, found by where the boxes stand.
 *
 * The boxes are indexed by where they stand, so a search only compares the boxes around one
 * rather than every box on the sheet. Two boxes that lie near one another always share a cell,
 * and the distance between them is still measured, so the groups are the same ones a search
 * through every pair would have found.
 */
function groupsNear(boxes: Box[], margin: number): number[] {
  const groups = new Groups(boxes.length),
    size = Math.max(margin, 1e-9),
    cells = new Map<string, number[]>(),
    wide = new Set<number>()
  const rangeOf = (box: Box) => cellRange(grow(box, margin / 2), size)
  const ranges = boxes.map((box, index) => {
    const range = rangeOf(box)
    if ((range.x1 - range.x0 + 1) * (range.y1 - range.y0 + 1) > maximumCells) {
      wide.add(index)
      return range
    }
    for (let x = range.x0; x <= range.x1; x++)
      for (let y = range.y0; y <= range.y1; y++) {
        const key = `${x}:${y}`
        const cell = cells.get(key)
        if (cell) cell.push(index)
        else cells.set(key, [index])
      }
    return range
  })
  boxes.forEach((box, index) => {
    if (wide.has(index)) return
    const range = ranges[index]
    for (let x = range.x0; x <= range.x1; x++)
      for (let y = range.y0; y <= range.y1; y++) {
        const cell = cells.get(`${x}:${y}`)
        if (!cell) continue
        for (const other of cell) {
          if (other <= index) continue
          if (near(box, boxes[other], margin)) groups.union(index, other)
        }
      }
  })
  // A box that covers more cells than a cell may hold is compared with every other box.
  for (const index of wide) {
    const box = boxes[index]
    for (let other = 0; other < boxes.length; other++) {
      if (other === index) continue
      if (near(box, boxes[other], margin)) groups.union(index, other)
    }
  }
  return boxes.map((_, index) => groups.find(index))
}

/**
 * The cell a box stands in. Two boxes that stand in the same cell lie near one another,
 * because the gap between them is no wider than the distance between where they stand.
 */
const cellOf = (box: Box, margin: number) =>
  margin > 0 ? `${Math.floor(box.minX / margin)}:${Math.floor(box.minY / margin)}` : `${box.minX}:${box.minY}`

/**
 * The groups of the entities that lie near one another, which are the plans a sheet holds.
 *
 * The entities that stand in the same cell lie near one another by construction, so they are
 * held together first. The cells are then joined by the distance between them, which needs only
 * the cells that lie near one another to be compared.
 */
export function groupNear(boxes: (Box | null)[], margin: number): number[] {
  const cells = new Map<string, { members: number[]; hull: Box }>()
  boxes.forEach((box, index) => {
    if (!box) return
    const key = cellOf(box, margin)
    const cell = cells.get(key)
    if (!cell) {
      cells.set(key, { members: [index], hull: { ...box } })
      return
    }
    cell.members.push(index)
    cell.hull = {
      minX: Math.min(cell.hull.minX, box.minX),
      minY: Math.min(cell.hull.minY, box.minY),
      maxX: Math.max(cell.hull.maxX, box.maxX),
      maxY: Math.max(cell.hull.maxY, box.maxY),
    }
  })
  const entries = [...cells.entries()]
  const roots = groupsNear(
    entries.map(([, cell]) => cell.hull),
    margin,
  )
  const rootOfCell = new Map<string, number>()
  entries.forEach(([key], index) => rootOfCell.set(key, roots[index]))
  // The groups are numbered above the entities, so that the group of an entity that lies
  // nowhere is never mistaken for the group of the entities that share its number.
  return boxes.map((box, index) => {
    if (!box) return index
    const root = rootOfCell.get(cellOf(box, margin))
    return root === undefined ? index : root + boxes.length
  })
}
