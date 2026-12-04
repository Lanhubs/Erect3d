import { BufferAttribute, ExtrudeGeometry, Shape, type BufferGeometry } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Wall } from '../../domain/types'
import { wallLength } from '../math'
import type { PrismPiece } from './types'

/** Extrude a resolved plan footprint, with UVs measured along the actual wall. */
export function wallPrismGeometry(wall: Wall, piece: PrismPiece): BufferGeometry {
  const shape = new Shape()
  piece.polygon.forEach((point, index) =>
    index ? shape.lineTo(point.x, -point.z) : shape.moveTo(point.x, -point.z),
  )
  shape.closePath()
  const raw = new ExtrudeGeometry(shape, {
    depth: Math.max(0.001, piece.top - piece.bottom),
    bevelEnabled: false,
    steps: 1,
  })
  raw.rotateX(-Math.PI / 2)
  raw.translate(0, piece.bottom, 0)
  const length = wallLength(wall),
    dx = (wall.end.x - wall.start.x) / length,
    dz = (wall.end.z - wall.start.z) / length,
    origin = wall.start.x * dx + wall.start.z * dz,
    position = raw.getAttribute('position'),
    uv = new Float32Array(position.count * 2)
  for (let index = 0; index < position.count; index++) {
    uv[index * 2] = (position.getX(index) * dx + position.getZ(index) * dz - origin) / length
    uv[index * 2 + 1] = position.getY(index) / wall.height
  }
  raw.setAttribute('uv', new BufferAttribute(uv, 2))
  const geometry = mergeVertices(raw)
  raw.dispose()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
