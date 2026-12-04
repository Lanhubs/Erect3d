import { useEffect, useMemo } from 'react'
import { DoubleSide, Quaternion, Vector3 } from 'three'
import type { RoofFace, Vertex } from '../geometry/roof'
import { fasciaBandGeometry } from '../geometry/fasciaGeometry'

export function FasciaBand({
  edges,
  faces,
  depth,
  thickness,
  color,
}: {
  edges: [Vertex, Vertex][]
  faces: RoofFace[]
  depth: number
  thickness: number
  color: string
}) {
  const geometry = useMemo(
    () => fasciaBandGeometry(edges, faces, depth, thickness),
    [edges, faces, depth, thickness],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  if (!edges.length || depth <= 0 || thickness <= 0) return null
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial color={color} metalness={0.28} roughness={0.55} side={DoubleSide} />
    </mesh>
  )
}

export function Fascia({
  a,
  b,
  depth,
  thickness,
  color,
}: {
  a: Vertex
  b: Vertex
  depth: number
  thickness: number
  color: string
}) {
  const direction = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const length = direction.length()
  if (length < 0.01) return null
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), direction.normalize())
  return (
    <mesh
      position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - depth / 2, (a[2] + b[2]) / 2]}
      quaternion={rotation}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[length, depth, thickness]} />
      <meshStandardMaterial color={color} metalness={0.28} roughness={0.55} />
    </mesh>
  )
}

export function Edge({ a, b, radius, color }: { a: Vertex; b: Vertex; radius: number; color: string }) {
  const direction = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const length = direction.length()
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize())
  return (
    <mesh
      position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]}
      quaternion={rotation}
      castShadow
    >
      <cylinderGeometry args={[radius, radius, length, 8]} />
      <meshStandardMaterial color={color} metalness={0.25} roughness={0.4} />
    </mesh>
  )
}

export function FrameMember({ a, b }: { a: Vertex; b: Vertex }) {
  const direction = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const length = direction.length()
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize())
  return (
    <mesh
      position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]}
      quaternion={rotation}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[0.16, length, 0.16]} />
      <meshStandardMaterial color="#59666a" metalness={0.58} roughness={0.48} />
    </mesh>
  )
}
