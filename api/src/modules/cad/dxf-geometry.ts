import type { IEntity, IPoint } from 'dxf-parser'
import type { CadPoint } from './types'
import { project, scaleOf, type CadTransform, type PlacedEntity } from './dxf-transform'
import { isTextEntity, readText } from './dxf-text'

type Vertex = IPoint & { bulge?: number }

/** One drawing entity with the meaning a vector interpretation needs: type, layer and text. */
export type CadEntity = {
  type: string
  layer: string
  blockName?: string
  depth: number
  points: CadPoint[]
  closed: boolean
  /** True when the entity is drawn as an arc, so a swing is never read as a straight wall. */
  curved: boolean
  text?: string
  textAt?: CadPoint
  textHeight?: number
}

const arcSteps = (sweep: number) => Math.max(6, Math.min(96, Math.ceil(Math.abs(sweep) / 0.05)))

/** Center and radius are already in drawing units; only the sampling is done here. */
export function arcPoints(center: CadPoint, radius: number, from: number, sweep: number): CadPoint[] {
  const steps = arcSteps(sweep)
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = from + (sweep * index) / steps
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }
  })
}

// A polyline bulge is the tangent of a quarter of the included angle, so rebuilding the arc
// keeps door swings and curved walls readable after rasterisation.
export function bulgePoints(from: CadPoint, to: CadPoint, bulge: number): CadPoint[] {
  const sweep = 4 * Math.atan(bulge),
    chord = Math.hypot(to.x - from.x, to.y - from.y)
  if (!Number.isFinite(sweep) || Math.abs(sweep) < 1e-6 || chord < 1e-9) return [to]
  const radius = chord / (2 * Math.sin(Math.abs(sweep) / 2)),
    // The centre of the arc lies off the chord midpoint, and which side it sits on depends on
    // the direction the arc turns. Without that sign the arc misses the vertex it was given,
    // and a long polyline of bulged vertices drifts away from the drawing entirely.
    turn = sweep > 0 ? 1 : -1,
    normal = { x: (to.x - from.x) / chord, y: (to.y - from.y) / chord },
    center = {
      x: (from.x + to.x) / 2 - turn * normal.y * radius * Math.cos(sweep / 2),
      y: (from.y + to.y) / 2 + turn * normal.x * radius * Math.cos(sweep / 2),
    }
  return arcPoints(center, radius, Math.atan2(from.y - center.y, from.x - center.x), sweep).slice(1)
}

function vertices(points: Vertex[], transform: CadTransform): CadPoint[] {
  const out: CadPoint[] = []
  points.forEach((point, index) => {
    const at = project(point, transform)
    if (index === 0) out.push(at)
    else {
      const previous = points[index - 1]
      out.push(...(previous?.bulge ? bulgePoints(out[out.length - 1], at, previous.bulge) : [at]))
    }
  })
  return out
}

function ellipsePoints(entity: IEntity, transform: CadTransform): CadPoint[] {
  const value = entity as unknown as { center: IPoint; majorAxisEndPoint: IPoint; axisRatio: number }
  const radius = Math.hypot(value.majorAxisEndPoint.x, value.majorAxisEndPoint.y),
    minor = radius * (value.axisRatio || 1),
    tilt = Math.atan2(value.majorAxisEndPoint.y, value.majorAxisEndPoint.x)
  return Array.from({ length: 49 }, (_, index) => {
    const angle = (Math.PI * 2 * index) / 48
    return project(
      {
        x:
          value.center.x +
          radius * Math.cos(angle) * Math.cos(tilt) -
          minor * Math.sin(angle) * Math.sin(tilt),
        y:
          value.center.y +
          radius * Math.cos(angle) * Math.sin(tilt) +
          minor * Math.sin(angle) * Math.cos(tilt),
      },
      transform,
    )
  })
}

function curvedGeometry(
  entity: IEntity,
  transform: CadTransform,
): { points: CadPoint[]; closed: boolean } | null {
  const value = entity as unknown as {
    center: IPoint
    radius: number
    startAngle?: number
    endAngle?: number
  }
  const center = project(value.center, transform),
    radius = value.radius * scaleOf(transform)
  if (!(radius > 0) || !Number.isFinite(radius)) return null
  if (entity.type === 'CIRCLE') return { points: arcPoints(center, radius, 0, Math.PI * 2), closed: true }
  let sweep = (value.endAngle || 0) - (value.startAngle || 0)
  if (sweep <= 0) sweep += Math.PI * 2
  return { points: arcPoints(center, radius, value.startAngle || 0, sweep), closed: false }
}

function linedGeometry(
  entity: IEntity,
  transform: CadTransform,
): { points: CadPoint[]; closed: boolean } | null {
  const value = entity as unknown as {
    vertices?: Vertex[]
    points?: IPoint[]
    shape?: boolean
    closed?: boolean
  }
  const list: Vertex[] = value.vertices || value.points || []
  if (list.length < 2) return null
  return { points: vertices(list, transform), closed: Boolean(value.shape ?? value.closed) }
}

export function geometry(
  entity: IEntity,
  transform: CadTransform,
): { points: CadPoint[]; closed: boolean } | null {
  switch (entity.type) {
    case 'LINE':
    case 'LWPOLYLINE':
    case 'POLYLINE':
    case 'SOLID':
      return linedGeometry(entity, transform)
    case 'SPLINE': {
      const spline = entity as unknown as { fitPoints?: IPoint[]; controlPoints?: IPoint[]; closed?: boolean }
      const points = spline.fitPoints || spline.controlPoints || []
      return points.length < 2
        ? null
        : { points: vertices(points, transform), closed: Boolean(spline.closed) }
    }
    case 'ARC':
    case 'CIRCLE':
      return curvedGeometry(entity, transform)
    case 'ELLIPSE':
      return { points: ellipsePoints(entity, transform), closed: true }
    default:
      return null
  }
}

/** A solid face has no plan meaning on its own, but its footprint can still be read. */
export function planFace(
  entity: IEntity,
  transform: CadTransform,
): { points: CadPoint[]; closed: boolean } | null {
  return entity.type === '3DFACE' ? linedGeometry(entity, transform) : null
}

const curveTypes = new Set(['ARC', 'CIRCLE', 'ELLIPSE', 'SPLINE'])

/** A polyline vertex carrying a bulge draws an arc, which is how swings are authored. */
function bulged(entity: IEntity): boolean {
  const value = entity as unknown as { vertices?: { bulge?: number }[] }
  return (value.vertices || []).some((vertex) => Boolean(vertex.bulge))
}

/** Every placed entity as a typed, layered, named shape; nothing is flattened away. */
export function describe(placed: PlacedEntity[]): CadEntity[] {
  const out: CadEntity[] = []
  for (const { entity, transform, blockName, depth } of placed) {
    const base = { type: entity.type, layer: entity.layer || '', blockName, depth }
    if (isTextEntity(entity)) {
      const found = readText(entity, transform)
      if (found)
        out.push({
          ...base,
          points: [],
          closed: false,
          curved: false,
          text: found.text,
          textAt: found.at,
          textHeight: found.height,
        })
      continue
    }
    const shape = geometry(entity, transform) ?? planFace(entity, transform)
    if (!shape || !shape.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)))
      continue
    out.push({
      ...base,
      points: shape.points,
      closed: shape.closed,
      curved: curveTypes.has(entity.type) || bulged(entity),
    })
  }
  return out
}
