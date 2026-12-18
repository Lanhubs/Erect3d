import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { RoofFace, Vertex } from './roof'
import { ROOF_THICKNESS } from './roofSeat'
import { snapCoord } from './math'
// Each roof plane has outward/upward winding, physical UVs and a distinct
// underside. A two-sided textured plane cannot represent a roof soffit.
function roofUvAxes(a: Vertex, b: Vertex, c: Vertex) {
  const ab = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    ac = new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]),
    normal = new Vector3().crossVectors(ab, ac).normalize()
  if (normal.y < 0) normal.multiplyScalar(-1)
  const slope = new Vector3(0, 1, 0).addScaledVector(normal, -normal.y)
  if (slope.lengthSq() < 1e-10) slope.set(0, 0, 1)
  slope.normalize()
  return { across: new Vector3().crossVectors(normal, slope).normalize(), slope }
}

export function roofSurfaceGeometry(faces: RoofFace[], top = true) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  for (const face of faces) {
    if (face.length < 3) continue
    const [a, b, c] = face,
      ab = b.map((n, i) => n - a[i]),
      ac = c.map((n, i) => n - a[i])
    const ny = ab[2] * ac[0] - ab[0] * ac[2],
      start = positions.length / 3,
      axes = roofUvAxes(face[0], face[1], face[2])
    for (const [x, y, z] of face) {
      positions.push(snapCoord(x), snapCoord(y), snapCoord(z))
      uv.push((x * axes.across.x + y * axes.across.y + z * axes.across.z) / 2)
      uv.push((x * axes.slope.x + y * axes.slope.y + z * axes.slope.z) / 2)
    }
    for (let i = 1; i < face.length - 1; i++)
      indices.push(...(top && ny < 0 ? [start, start + i + 1, start + i] : [start, start + i, start + i + 1]))
  }
  const raw = new BufferGeometry()
  raw.setAttribute('position', new Float32BufferAttribute(positions, 3))
  raw.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  raw.setIndex(indices)
  raw.computeVertexNormals()
  // Vertices are shared within a plane; hard folds retain their own normals.
  const geometry = mergeVertices(raw)
  raw.dispose()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
export function roofSoffitGeometry(surface: BufferGeometry, depth = ROOF_THICKNESS) {
  const geometry = surface.clone(),
    index = geometry.getIndex()!
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i)
    index.setX(i, index.getX(i + 2))
    index.setX(i + 2, a)
  }
  geometry.translate(0, -depth, 0)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
