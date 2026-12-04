import { BufferGeometry, Float32BufferAttribute } from 'three'
import { GUTTER_RADIUS, GUTTER_THICKNESS } from './roofDrainage'

/** An open half-round channel with inner, outer, lip and end-cap surfaces. */
export function gutterGeometry(length: number, radius = GUTTER_RADIUS, thickness = GUTTER_THICKNESS) {
  const steps = 12,
    positions: number[] = [],
    indices: number[] = []
  for (let side = 0; side < 2; side++)
    for (let shell = 0; shell < 2; shell++) {
      const r = radius - shell * thickness,
        x = (side - 0.5) * length
      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps) * Math.PI
        positions.push(x, -r * Math.sin(angle), r * Math.cos(angle))
      }
    }
  const at = (side: number, shell: number, index: number) => (side * 2 + shell) * (steps + 1) + index,
    quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d)
  for (let i = 0; i < steps; i++) {
    quad(at(0, 0, i), at(1, 0, i), at(1, 0, i + 1), at(0, 0, i + 1))
    quad(at(0, 1, i + 1), at(1, 1, i + 1), at(1, 1, i), at(0, 1, i))
    quad(at(0, 0, i + 1), at(0, 1, i + 1), at(0, 1, i), at(0, 0, i))
    quad(at(1, 0, i), at(1, 1, i), at(1, 1, i + 1), at(1, 0, i + 1))
  }
  for (const i of [0, steps]) quad(at(0, 0, i), at(0, 1, i), at(1, 1, i), at(1, 0, i))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
