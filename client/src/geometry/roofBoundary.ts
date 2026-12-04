import type { RoofFace, Vertex } from './roof'

const keyOf = (a: Vertex, b: Vertex) => {
  const key = (v: Vertex) => `${v[0].toFixed(6)},${v[2].toFixed(6)}`
  const first = key(a),
    second = key(b)
  return first < second ? `${first}|${second}` : `${second}|${first}`
}

/**
 * Return the real outer perimeter of a triangulated roof. Splitting at every
 * vertex on an edge handles T-junctions between differently clipped planes;
 * counting unmatched whole triangles would mistake those folds for the shell.
 */
export function roofBoundaryEdges(faces: RoofFace[]): [Vertex, Vertex][] {
  const points = faces.flat(),
    edges = new Map<string, { a: Vertex; b: Vertex; count: number }>()
  for (const face of faces)
    for (let index = 0; index < face.length; index++) {
      const start = face[index],
        end = face[(index + 1) % face.length]
      const dx = end[0] - start[0],
        dz = end[2] - start[2],
        length = Math.hypot(dx, dz)
      if (length < 1e-9) continue
      const cuts = [0, 1]
      for (const point of points) {
        const t = ((point[0] - start[0]) * dx + (point[2] - start[2]) * dz) / (length * length)
        if (t <= 1e-8 || t >= 1 - 1e-8) continue
        const error = Math.abs(dx * (point[2] - start[2]) - dz * (point[0] - start[0])) / length
        if (error < 1e-7) cuts.push(t)
      }
      const sorted = [...new Set(cuts.map((cut) => Number(cut.toFixed(8))))].sort((a, b) => a - b),
        at = (t: number): Vertex => start.map((value, axis) => value + (end[axis] - value) * t) as Vertex
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = at(sorted[i]),
          b = at(sorted[i + 1]),
          key = keyOf(a, b),
          existing = edges.get(key)
        if (existing) existing.count++
        else edges.set(key, { a, b, count: 1 })
      }
    }
  return [...edges.values()].filter((edge) => edge.count === 1).map(({ a, b }) => [a, b])
}
