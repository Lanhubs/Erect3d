import { useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three'
import type { Roof } from '../domain/types'
import type { RoofFace, Vertex } from '../geometry/roof'
import { roofSurfaceProperties } from './roofTextures'
import { roofSurfaceGeometry, roofSoffitGeometry } from '../geometry/roofSurfaceGeometry'
import { ROOF_THICKNESS } from '../geometry/roofSeat'
import { roofBoundaryEdges } from '../geometry/roofBoundary'
import { snapCoord } from '../geometry/math'
import { useGraphicsSettings } from './GraphicsRuntime'

function shellGeometry(faces: RoofFace[]) {
  const positions: number[] = []
  for (const [a, b] of roofBoundaryEdges(faces)) {
    const belowA: Vertex = [snapCoord(a[0]), snapCoord(a[1] - ROOF_THICKNESS), snapCoord(a[2])]
    const belowB: Vertex = [snapCoord(b[0]), snapCoord(b[1] - ROOF_THICKNESS), snapCoord(b[2])]
    positions.push(...a, ...b, ...belowB, ...a, ...belowB, ...belowA)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function CrossRoofSurface({
  faces,
  roof,
  showSides = true,
}: {
  faces: RoofFace[]
  roof: Roof
  showSides?: boolean
}) {
  const { tier } = useGraphicsSettings()
  const surfaceProps = useMemo(() => roofSurfaceProperties(roof.material), [roof.material])
  const geometry = useMemo(() => roofSurfaceGeometry(faces), [faces])
  const soffit = useMemo(() => roofSoffitGeometry(geometry), [geometry])
  const sides = useMemo(() => (showSides ? shellGeometry(faces) : null), [faces, showSides])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => soffit.dispose(), [soffit])
  useEffect(() => () => sides?.dispose(), [sides])
  return (
    <group>
      <mesh geometry={geometry} castShadow receiveShadow>
        {roof.material === 'glass' ? (
          <meshPhysicalMaterial
            color={roof.color}
            metalness={0.08}
            roughness={0.12}
            transmission={0.4}
            transparent
            opacity={0.68}
            side={DoubleSide}
            depthWrite={false}
          />
        ) : (
          <meshStandardMaterial
            map={surfaceProps.map}
            normalMap={tier === 'performance' ? undefined : surfaceProps.normalMap}
            normalScale={tier === 'performance' ? undefined : surfaceProps.normalScale}
            roughnessMap={tier === 'performance' ? undefined : surfaceProps.roughnessMap}
            color={roof.color}
            metalness={surfaceProps.metalness}
            roughness={surfaceProps.roughness}
            shadowSide={DoubleSide}
          />
        )}
      </mesh>
      {roof.material !== 'glass' && (
        <mesh geometry={soffit} receiveShadow>
          <meshStandardMaterial color="#d2d1c9" roughness={0.9} />
        </mesh>
      )}
      {sides && (
        <mesh geometry={sides} castShadow receiveShadow>
          <meshStandardMaterial color={roof.color} metalness={0.18} roughness={0.65} side={DoubleSide} />
        </mesh>
      )}
    </group>
  )
}
