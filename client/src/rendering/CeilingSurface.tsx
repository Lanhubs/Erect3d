import { useEffect, useMemo } from 'react'
import type { Point, Room } from '../domain/types'
import { SharedStandardMaterial } from './SharedStandardMaterial'
import { ceilingGeometry } from './ceilingGeometry'

export function CeilingSurface({
  room,
  openings,
  height,
  elevation = 0,
}: {
  room: Room
  openings: Point[][]
  height: number
  elevation?: number
}) {
  const geometry = useMemo(
    () => ceilingGeometry(room, openings, height + elevation),
    [room.polygon, openings, height, elevation],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} receiveShadow castShadow>
      <SharedStandardMaterial color="#ece9e2" roughness={0.94} />
    </mesh>
  )
}
