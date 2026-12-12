import { SharedStandardMaterial } from './SharedStandardMaterial'
import { useMemo } from 'react'
import { DoubleSide } from 'three'
import type { Point, Room, Selection } from '../domain/types'
import { roomShapes } from './roomShape'
import { materialRoughness } from './materials'
import { floorMaterialMaps, floorTexture } from './textures'
import { SportsFloorDetails } from './SportsFloorDetails'
import { useGraphicsSettings } from './GraphicsRuntime'

export function RoomSurface({
  room,
  ceiling,
  select,
  openings = [],
  elevation = 0,
}: {
  room: Room
  ceiling?: boolean
  select?: (selection: Selection) => void
  openings?: Point[][]
  elevation?: number
}) {
  const { tier } = useGraphicsSettings()
  const shapes = useMemo(() => roomShapes(room, openings), [room, openings])
  const basketball = room.category === 'basketball-court',
    specialFloor = room.category === 'football-pitch' || room.category === 'table-tennis-hall' || basketball
  const floorMaps = useMemo(
    () => (specialFloor || ceiling ? null : floorMaterialMaps(room.material)),
    [specialFloor, ceiling, room.material],
  )
  const position: [number, number, number] = [
    0,
    elevation + (ceiling ? room.ceilingHeight || 2.9 : specialFloor ? 0.04 : 0.006),
    0,
  ]
  return (
    <group>
      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        position={position}
        receiveShadow
        onPointerOver={(event) => {
          if (ceiling) return
          event.stopPropagation()
          const canvas = document.querySelector<HTMLCanvasElement>('.viewer canvas')
          if (canvas) canvas.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          if (!ceiling) {
            const canvas = document.querySelector<HTMLCanvasElement>('.viewer canvas')
            if (canvas) canvas.style.cursor = ''
          }
        }}
        onClick={(event) => {
          if (!ceiling && select) {
            event.stopPropagation()
            select({ kind: 'room', id: room.id })
          }
        }}
      >
        <shapeGeometry args={[shapes]} />
        {ceiling ? (
          <SharedStandardMaterial color="#e8e5dd" roughness={0.96} side={DoubleSide} />
        ) : (
          <SharedStandardMaterial
            color={
              basketball
                ? '#e4c797'
                : specialFloor
                  ? room.category === 'football-pitch'
                    ? '#4c8850'
                    : '#72866a'
                  : '#ffffff'
            }
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-4}
            map={basketball ? floorTexture('timber') : specialFloor ? undefined : floorMaps?.map}
            normalMap={tier !== 'performance' && floorMaps ? floorMaps.normalMap : undefined}
            normalScale={tier !== 'performance' && floorMaps ? floorMaps.normalScale : undefined}
            roughnessMap={tier !== 'performance' && floorMaps ? floorMaps.roughnessMap : undefined}
            roughness={basketball ? 0.48 : specialFloor ? 0.94 : materialRoughness[room.material]}
            side={DoubleSide}
          />
        )}
      </mesh>
      {!ceiling && specialFloor && <SportsFloorDetails room={room} />}
    </group>
  )
}
