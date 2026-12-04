export type Box = { minX: number; minY: number; maxX: number; maxY: number }

/**
 * The points that lie in an area, found by where they stand rather than by being compared with
 * every other point. A point can be taken out of the grid once it has been used, which keeps a
 * search from looking at the same point again.
 */
export class PointGrid {
  private readonly cells = new Map<string, number[]>()
  private readonly places = new Map<number, { key: string; at: number }>()
  constructor(private readonly size: number) {}
  add(index: number, point: { x: number; y: number }) {
    const key = this.keyOf(point)
    const cell = this.cells.get(key)
    if (cell) {
      this.places.set(index, { key, at: cell.length })
      cell.push(index)
      return
    }
    this.cells.set(key, [index])
    this.places.set(index, { key, at: 0 })
  }
  remove(index: number) {
    const place = this.places.get(index)
    if (!place) return
    const cell = this.cells.get(place.key)
    if (!cell) return
    const last = cell.pop()!
    if (last !== index) {
      cell[place.at] = last
      this.places.set(last, { key: place.key, at: place.at })
    }
    this.places.delete(index)
  }
  /** The cells that cover an area, so a query visits only what lies near it. */
  *covering(box: { minX: number; minY: number; maxX: number; maxY: number }) {
    const x0 = Math.floor(box.minX / this.size),
      x1 = Math.floor(box.maxX / this.size),
      y0 = Math.floor(box.minY / this.size),
      y1 = Math.floor(box.maxY / this.size)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const cell = this.cells.get(`${x}:${y}`)
        if (cell) yield cell
      }
  }
  private keyOf(point: { x: number; y: number }) {
    return `${Math.floor(point.x / this.size)}:${Math.floor(point.y / this.size)}`
  }
}

/**
 * A grid whose cells hold the points about as sparsely as the points lie. The size of a cell
 * only changes how fast a search runs, never what it finds.
 */
export function gridOf(points: { x: number; y: number }[]): PointGrid {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  // The longer side carries the spacing, so points that lie on one line are spread as well.
  const span = Math.max(maxX - minX, maxY - minY)
  const spacing = span / Math.sqrt(Math.max(1, points.length))
  const grid = new PointGrid(spacing > 0 ? spacing : 1)
  points.forEach((point, index) => grid.add(index, point))
  return grid
}
