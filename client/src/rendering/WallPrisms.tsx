import { memo, useEffect, useMemo } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { Wall } from '../domain/types'
import type { Solid } from '../geometry/walls'
import { wallPrismGeometry, wallPrismPieces, type PrismPiece, type WallJoin } from '../geometry/junctions'
import { wallLength } from '../geometry/math'
import { materialRoughness, shadeColor } from './materials'
import { SharedStandardMaterial } from './SharedStandardMaterial'
import { wallMaterialMaps } from './wallTextures'
import { useGraphicsSettings } from './GraphicsRuntime'

function PrismMesh({
  wall,
  piece,
  color,
  maps,
}: {
  wall: Wall
  piece: PrismPiece
  color: string
  maps?: ReturnType<typeof wallMaterialMaps>
}) {
  const geometry = useMemo(() => wallPrismGeometry(wall, piece), [wall, piece])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <SharedStandardMaterial
        {...(maps
          ? {
              map: maps.map,
              ...(maps.normalMap ? { normalMap: maps.normalMap, normalScale: maps.normalScale } : {}),
              ...(maps.roughnessMap ? { roughnessMap: maps.roughnessMap } : {}),
            }
          : {})}
        color={
          piece.kind === 'core' ? shadeColor(color, 0.88) : piece.kind === 'skirting' ? '#a4a299' : color
        }
        roughness={piece.kind === 'skirting' ? 0.76 : materialRoughness[wall.material]}
      />
    </mesh>
  )
}

export const WallPrisms = memo(function WallPrisms({
  wall,
  solids,
  join,
  optimized,
  color,
  pick,
  enter,
  leave,
}: {
  wall: Wall
  solids: Solid[]
  join?: WallJoin
  optimized: boolean
  color: string
  pick: (event: ThreeEvent<MouseEvent>) => void
  enter: (event: ThreeEvent<PointerEvent>) => void
  leave: () => void
}) {
  const { tier } = useGraphicsSettings()
  const pieces = useMemo(
    () => wallPrismPieces(wall, solids, join, optimized),
    [wall, solids, join, optimized],
  )
  const maps = useMemo(() => {
    const full = wallMaterialMaps(wall.material, wallLength(wall), wall.height)
    return tier === 'performance' ? { map: full.map } : full
  }, [wall, tier])
  return (
    <group onClick={pick} onPointerOver={enter} onPointerOut={leave}>
      {pieces.map((piece, index) => (
        <PrismMesh
          key={index}
          wall={wall}
          piece={piece}
          color={color}
          maps={
            piece.kind === 'full' || piece.kind === 'skin'
              ? (maps as ReturnType<typeof wallMaterialMaps>)
              : undefined
          }
        />
      ))}
    </group>
  )
})
