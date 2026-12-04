import { ExtrudeGeometry } from 'three'
import type { Point, Room } from '../domain/types'
import { roomShapes } from './roomShape'

export const CEILING_THICKNESS = 0.08

/** The top seats on the slab/roof datum; the finished ceiling hangs below it. */
export function ceilingGeometry(room: Room, openings: Point[][], height: number) {
  const geometry = new ExtrudeGeometry(roomShapes(room, openings), {
    depth: CEILING_THICKNESS,
    bevelEnabled: false,
    steps: 1,
  })
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0, height, 0)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
