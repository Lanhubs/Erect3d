import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Point } from '../domain/types'
import type { RoofFace, Vertex } from './roof'
import { roofHeightAt } from './roofClosure'

type EdgeInfo = {
  a: Vertex
  b: Vertex
  dir: Point
  out: Point
  startOuter: Point
  endOuter: Point
  startJoined: boolean
  endJoined: boolean
}

const keyXZ = (v: Vertex) => `${v[0].toFixed(4)},${v[2].toFixed(4)}`
const cross = (a: Point, b: Point) => a.x * b.z - a.z * b.x

function outwardNormal(a: Vertex, b: Vertex, dir: Point, faces: RoofFace[]): Point {
  const left = { x: -dir.z, z: dir.x },
    right = { x: dir.z, z: -dir.x }
  const mx = (a[0] + b[0]) / 2,
    mz = (a[2] + b[2]) / 2
  const inL = roofHeightAt(faces, { x: mx + left.x * 0.025, z: mz + left.z * 0.025 }) !== null
  const inR = roofHeightAt(faces, { x: mx + right.x * 0.025, z: mz + right.z * 0.025 }) !== null
  if (inL && !inR) return right
  if (inR && !inL) return left
  return right
}

function intersectLines(p1: Point, d1: Point, p2: Point, d2: Point): Point | null {
  const det = cross(d1, d2)
  if (Math.abs(det) < 1e-6) return null
  const dx = p2.x - p1.x,
    dz = p2.z - p1.z
  const t = cross({ x: dx, z: dz }, d2) / det
  return { x: p1.x + d1.x * t, z: p1.z + d1.z * t }
}

function pushQuad(positions: number[], normals: number[], v0: Vertex, v1: Vertex, v2: Vertex, v3: Vertex) {
  const ux = v1[0] - v0[0],
    uy = v1[1] - v0[1],
    uz = v1[2] - v0[2]
  const vx = v2[0] - v0[0],
    vy = v2[1] - v0[1],
    vz = v2[2] - v0[2]
  let nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx
  const len = Math.hypot(nx, ny, nz) || 1
  nx /= len
  ny /= len
  nz /= len
  for (const v of [v0, v1, v2, v0, v2, v3]) {
    positions.push(v[0], v[1], v[2])
    normals.push(nx, ny, nz)
  }
}

/**
 * Build a single plumb, corner-mitred fascia geometry along roof perimeter edges.
 * Boards sit from the roof perimeter [0] outward by `thickness`, with plumb drops
 * of `depth` in world Y so sloped barge boards never tilt out of vertical.
 */
export function fasciaBandGeometry(
  edges: [Vertex, Vertex][],
  faces: RoofFace[],
  depth: number,
  thickness: number,
): BufferGeometry {
  const geometry = new BufferGeometry()
  if (depth <= 0 || thickness <= 0 || !edges.length) {
    geometry.setAttribute('position', new Float32BufferAttribute([], 3))
    geometry.setAttribute('normal', new Float32BufferAttribute([], 3))
    return geometry
  }
  const items: EdgeInfo[] = []
  const byVertex = new Map<string, { edge: EdgeInfo; atStart: boolean }[]>()
  for (const [a, b] of edges) {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      len = Math.hypot(dx, dz)
    if (len < 0.005) continue
    const dir = { x: dx / len, z: dz / len }
    const out = outwardNormal(a, b, dir, faces)
    const info: EdgeInfo = {
      a,
      b,
      dir,
      out,
      startOuter: { x: a[0] + out.x * thickness, z: a[2] + out.z * thickness },
      endOuter: { x: b[0] + out.x * thickness, z: b[2] + out.z * thickness },
      startJoined: false,
      endJoined: false,
    }
    items.push(info)
    const ka = keyXZ(a),
      kb = keyXZ(b)
    byVertex.set(ka, [...(byVertex.get(ka) || []), { edge: info, atStart: true }])
    byVertex.set(kb, [...(byVertex.get(kb) || []), { edge: info, atStart: false }])
  }
  const limit = thickness * 3.5
  for (const refs of byVertex.values()) {
    if (refs.length !== 2) continue
    const [r0, r1] = refs
    const p0 = r0.atStart ? r0.edge.a : r0.edge.b
    const p1 = r1.atStart ? r1.edge.a : r1.edge.b
    if (Math.abs(p0[1] - p1[1]) > 0.01) continue
    const o0 = { x: p0[0] + r0.edge.out.x * thickness, z: p0[2] + r0.edge.out.z * thickness }
    const o1 = { x: p1[0] + r1.edge.out.x * thickness, z: p1[2] + r1.edge.out.z * thickness }
    const hit = intersectLines(o0, r0.edge.dir, o1, r1.edge.dir)
    if (!hit) {
      if (Math.hypot(o0.x - o1.x, o0.z - o1.z) < 1e-4) {
        r0.edge[r0.atStart ? 'startJoined' : 'endJoined'] = true
        r1.edge[r1.atStart ? 'startJoined' : 'endJoined'] = true
      }
      continue
    }
    if (Math.hypot(hit.x - p0[0], hit.z - p0[2]) > limit) continue
    r0.edge[r0.atStart ? 'startOuter' : 'endOuter'] = hit
    r1.edge[r1.atStart ? 'startOuter' : 'endOuter'] = hit
    r0.edge[r0.atStart ? 'startJoined' : 'endJoined'] = true
    r1.edge[r1.atStart ? 'startJoined' : 'endJoined'] = true
  }
  const positions: number[] = [],
    normals: number[] = []
  for (const item of items) {
    // Orient quads consistently relative to outward normal.
    const ccw = cross(item.dir, item.out) > 0
    const [i0, i1, o0, o1] = ccw
      ? [item.a, item.b, item.startOuter, item.endOuter]
      : [item.b, item.a, item.endOuter, item.startOuter]
    const [j0, j1] = ccw ? [item.startJoined, item.endJoined] : [item.endJoined, item.startJoined]
    const ti0: Vertex = [i0[0], i0[1], i0[2]]
    const ti1: Vertex = [i1[0], i1[1], i1[2]]
    const bi0: Vertex = [i0[0], i0[1] - depth, i0[2]]
    const bi1: Vertex = [i1[0], i1[1] - depth, i1[2]]
    const to0: Vertex = [o0.x, i0[1], o0.z]
    const to1: Vertex = [o1.x, i1[1], o1.z]
    const bo0: Vertex = [o0.x, i0[1] - depth, o0.z]
    const bo1: Vertex = [o1.x, i1[1] - depth, o1.z]
    pushQuad(positions, normals, to0, bo0, bo1, to1) // outer face
    pushQuad(positions, normals, ti1, bi1, bi0, ti0) // inner face
    pushQuad(positions, normals, ti0, to0, to1, ti1) // top edge
    pushQuad(positions, normals, bi1, bo1, bo0, bi0) // bottom soffit-drip edge
    if (!j0) pushQuad(positions, normals, ti0, bi0, bo0, to0)
    if (!j1) pushQuad(positions, normals, to1, bo1, bi1, ti1)
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
