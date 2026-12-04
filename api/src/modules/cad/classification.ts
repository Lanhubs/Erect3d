import type { CadPoint } from './types'

/** A wall as the drawing states it, still in drawing units. */
export type ClassifiedWall = {
  id: string
  case: string
  points: CadPoint[]
  thickness: number
  closed: boolean
  evidence: string
  confidence: number
  curved: boolean
  /** True when the drawing stated the thickness itself rather than it being assumed. */
  measured: boolean
  /** The arc a curved wall follows, so the model can rebuild the curve rather than a chord. */
  curve?: {
    centre: CadPoint
    radius: number
    startAngle: number
    endAngle: number
  }
}

/** An opening as the drawing states it: a gap on a host wall, never a leaf. */
export type ClassifiedOpening = {
  id: string
  case: string
  kind: 'door' | 'window'
  wallId: string
  at: CadPoint
  width: number
  height: number
  sill: number
  axis: 'x' | 'y'
  evidence: string
  confidence: number
}

export type ClassifiedRoom = {
  id: string
  case: string
  name?: string
  points: CadPoint[]
  evidence: string
  confidence: number
}

export type ClassifiedElement = {
  id: string
  case: string
  kind: 'furniture' | 'column' | 'stair'
  points: CadPoint[]
  evidence: string
  confidence: number
}

export type ClassifiedText = {
  id: string
  text: string
  at: CadPoint
  evidence: string
}

/** A straight piece of a polyline, with the entity it came from. */
export type Segment = {
  from: CadPoint
  to: CadPoint
  entity: import('./dxf-geometry').CadEntity
}

/** The drawing as read, before it is turned into page coordinates. */
export type Classification = {
  walls: ClassifiedWall[]
  openings: ClassifiedOpening[]
  rooms: ClassifiedRoom[]
  elements: ClassifiedElement[]
  texts: ClassifiedText[]
  ignored: { kind: string; count: number; evidence: string }[]
  ambiguities: import('./ambiguity').VectorAmbiguity[]
}
