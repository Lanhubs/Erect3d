import type { ClassifiedText, ClassifiedWall } from '../src/modules/cad/classification'
import type { CadEntity } from '../src/modules/cad/dxf-geometry'
import type { CadPoint } from '../src/modules/cad/types'

/** A point in drawing units. */
export const at = (x: number, y: number): CadPoint => ({ x, y })

/** A drawing entity with the defaults every detector expects. */
export const entity = (overrides: Partial<CadEntity> & { points: CadPoint[] }): CadEntity => ({
  type: 'LWPOLYLINE',
  layer: '0',
  depth: 0,
  closed: false,
  curved: false,
  ...overrides,
})

/** An open stroke between two points. */
export const stroke = (layer: string, from: CadPoint, to: CadPoint): CadEntity =>
  entity({ layer, points: [from, to] })

/** A closed outline. */
export const ring = (layer: string, points: CadPoint[]): CadEntity => entity({ layer, points, closed: true })

/** A drawn arc. */
export const arc = (layer: string, points: CadPoint[]): CadEntity =>
  entity({ layer, points, type: 'ARC', curved: true })

/** A label placed on the drawing. */
export const label = (text: string, point: CadPoint, id: string): ClassifiedText => ({
  id,
  text,
  at: point,
  evidence: `text ${text}`,
})

/** A wall the reading has already accepted. */
export const wall = (overrides: Partial<ClassifiedWall> & { points: CadPoint[] }): ClassifiedWall => ({
  id: 'vx_w_1',
  case: 'C4',
  thickness: 0,
  closed: false,
  evidence: 'paired wall band, 200 units wide',
  confidence: 0.8,
  curved: false,
  measured: true,
  ...overrides,
})

/** The rectangle a band or a room is drawn as. */
export const rectangle = (layer: string, x: number, y: number, width: number, height: number) =>
  ring(layer, [at(x, y), at(x + width, y), at(x + width, y + height), at(x, y + height)])
