import { defaultRoof, type Point, type Roof } from '../../../../client/src/domain/types'
import { flatTypologies, type RoofFootprint } from '../../../../client/src/domain/roofForm'

/** The roof a building gets before the drawing states one. */
export function defaultRoofFor(typology: string): Roof {
  return flatTypologies.includes(typology)
    ? { ...defaultRoof, shape: 'hidden', material: 'membrane', pitch: 0 }
    : { ...defaultRoof }
}
/** A vertex that turns the other way makes the envelope concave. */
function isReflex(points: Point[], index: number) {
  const count = points.length,
    previous = points[(index - 1 + count) % count],
    current = points[index],
    next = points[(index + 1) % count]
  const cross =
    (current.x - previous.x) * (next.z - current.z) - (current.z - previous.z) * (next.x - current.x)
  return cross !== 0 && Math.sign(cross) !== Math.sign(areaSign(points))
}
function areaSign(points: Point[]) {
  let total = 0
  for (let index = 0; index < points.length; index++) {
    const a = points[index],
      b = points[(index + 1) % points.length]
    total += a.x * b.z - b.x * a.z
  }
  return Math.sign(total) || 1
}
/** The envelope's extent, and whether it turns back on itself. */
export function footprintShape(points: Point[]): RoofFootprint {
  if (points.length < 3) return { width: 0, depth: 0, reentrant: false }
  const xs = points.map((point) => point.x),
    zs = points.map((point) => point.z)
  return {
    width: Math.max(...xs) - Math.min(...xs),
    depth: Math.max(...zs) - Math.min(...zs),
    reentrant: points.some((_, index) => isReflex(points, index)),
  }
}
