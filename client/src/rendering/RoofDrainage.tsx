import { useEffect, useMemo } from 'react'
import { DoubleSide, Quaternion, Vector3 } from 'three'
import type { Point } from '../domain/types'
import type { Vertex } from '../geometry/roof'
import { gutterGeometry } from '../geometry/gutterGeometry'
import { DOWNPIPE_RADIUS, gutterEdge, roofDownpipes } from '../geometry/roofDrainage'
import { Edge } from './RoofMembers'

function Gutter({ a, b }: { a: Vertex; b: Vertex }) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    length = Math.hypot(dx, dy, dz),
    geometry = useMemo(() => gutterGeometry(length), [length])
  useEffect(() => () => geometry.dispose(), [geometry])
  if (length < 0.01) return null
  const rotation = new Quaternion().setFromUnitVectors(
    new Vector3(1, 0, 0),
    new Vector3(dx, dy, dz).normalize(),
  )
  return (
    <mesh
      geometry={geometry}
      position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]}
      quaternion={rotation}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial color="#59666a" metalness={0.55} roughness={0.38} side={DoubleSide} />
    </mesh>
  )
}

export function RoofDrainage({
  eaves,
  supports,
  fasciaDepth,
  fasciaThickness = 0.045,
  bottom,
  enabled,
  downpipes = false,
}: {
  eaves: [Vertex, Vertex][]
  supports: Point[][]
  fasciaDepth: number
  fasciaThickness?: number
  bottom: number
  enabled: boolean
  /** Downpipes are opt-in: exposed vertical pipes make a realistic roof look like wiring. */
  downpipes?: boolean
}) {
  const clearance = fasciaThickness > 0 ? fasciaThickness + 0.006 : 0.02
  const gutters = useMemo(
      () => eaves.map((edge) => gutterEdge(edge, supports, clearance)),
      [eaves, supports, clearance],
    ),
    pipes = useMemo(
      () => (downpipes ? roofDownpipes(eaves, supports, fasciaDepth, undefined, clearance) : []),
      [eaves, supports, fasciaDepth, clearance, downpipes],
    )
  if (!enabled) return null
  return (
    <group name="roof-drainage">
      {gutters.map(([a, b], index) => (
        <Gutter key={`gutter-${index}`} a={a} b={b} />
      ))}
      {downpipes &&
        pipes.map(({ gutter, wallTop }, index) => {
        const base: Vertex = [wallTop[0], bottom, wallTop[2]]
        return (
          <group key={`downpipe-${index}`}>
            <Edge a={gutter} b={wallTop} radius={DOWNPIPE_RADIUS} color="#59666a" />
            {wallTop[1] > bottom && <Edge a={wallTop} b={base} radius={DOWNPIPE_RADIUS} color="#59666a" />}
          </group>
        )
      })}
    </group>
  )
}
