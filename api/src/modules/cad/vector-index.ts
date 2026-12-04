import type { Candidate } from '../../contracts/analysis'
import type { VectorManifest } from './vector-manifest'

/** How many vector elements may join the shared candidate list before it is trimmed. */
export const vectorCandidateCap = 900
/** The points one wall may carry into the prompt, so a long polyline cannot flood it. */
const maximumPoints = 24

export type VectorPoint = { x: number; y: number }

export type VectorWall = {
  id: string
  case: string
  points: VectorPoint[]
  thickness: number
  curve?: { center: VectorPoint; radius: number; startAngle: number; endAngle: number }
  evidence: string
}

export type VectorOpening = {
  id: string
  case: string
  kind: 'door' | 'window'
  wallId: string
  at: VectorPoint
  width: number
  height: number
  sill: number
  axis: 'x' | 'y'
  evidence: string
}

export type VectorRoom = {
  id: string
  case: string
  name?: string
  points: VectorPoint[]
  evidence: string
}

export type VectorElement = {
  id: string
  case: string
  kind: 'furniture' | 'column' | 'stair'
  points: VectorPoint[]
  evidence: string
}

export type VectorGeometry = {
  units: string
  unitsOrigin: string
  metresPerUnit: number | null
  page: number
  pages: number
  walls: VectorWall[]
  openings: VectorOpening[]
  rooms: VectorRoom[]
  elements: VectorElement[]
  texts: { id: string; text: string }[]
  ignored: { kind: string; count: number }[]
  ambiguities: {
    id: string
    question: string
    options: string[]
    chosen: string
    evidence: string
    about?: string[]
  }[]
}

const thin = (points: VectorPoint[]) => {
  if (points.length <= maximumPoints) return points
  const step = (points.length - 1) / (maximumPoints - 1)
  return Array.from({ length: maximumPoints }, (_, index) => points[Math.round(index * step)])
}

/**
 * The bounded vector reading of a page: the geometry the interpreter needs and the questions the
 * drawing left open, with nothing that would swamp the prompt.
 */
export function vectorGeometry(manifest: VectorManifest): VectorGeometry {
  return {
    units: manifest.units,
    unitsOrigin: manifest.unitsOrigin,
    metresPerUnit: manifest.metresPerUnit,
    page: manifest.page,
    pages: manifest.pages,
    walls: manifest.walls.map((wall) => ({
      id: wall.id,
      case: wall.case,
      points: thin(wall.points),
      thickness: wall.thickness,
      ...(wall.curve ? { curve: wall.curve } : {}),
      evidence: wall.evidence,
    })),
    openings: manifest.openings.map((opening) => ({
      id: opening.id,
      case: opening.case,
      kind: opening.kind,
      wallId: opening.wallId,
      at: opening.at,
      width: opening.width,
      height: opening.height,
      sill: opening.sill,
      axis: opening.axis,
      evidence: opening.evidence,
    })),
    rooms: manifest.rooms.map((room) => ({
      id: room.id,
      case: room.case,
      ...(room.name ? { name: room.name } : {}),
      points: thin(room.points),
      evidence: room.evidence,
    })),
    elements: manifest.elements.map((element) => ({
      id: element.id,
      case: element.case,
      kind: element.kind,
      points: thin(element.points),
      evidence: element.evidence,
    })),
    texts: manifest.texts.map((text) => ({ id: text.id, text: text.text })),
    ignored: manifest.ignored.map((entry) => ({ kind: entry.kind, count: entry.count })),
    ambiguities: manifest.ambiguities.map((entry) => ({
      id: entry.id,
      question: entry.question,
      options: entry.options,
      chosen: entry.chosen,
      evidence: entry.evidence,
      ...(entry.about ? { about: entry.about } : {}),
    })),
  }
}

const note = (geometry: VectorGeometry, id: string) => {
  const open = geometry.ambiguities.filter((entry) => entry.about?.includes(id))
  if (!open.length) return ''
  return ` Open question: ${open.map((entry) => `${entry.question} Chosen: ${entry.chosen}`).join(' ')}`
}

/**
 * The vector reading as candidates, so the exact drawing geometry joins the same list the
 * interpreter already reads. The ids match the manifest, so a reading can be checked against it.
 */
export function vectorCandidates(manifest: VectorManifest): Candidate[] {
  const geometry = vectorGeometry(manifest),
    base = {
      confidence: 0.8,
      uncertainties: [] as string[],
      needsReview: true as const,
    },
    candidates: Candidate[] = []
  for (const wall of geometry.walls)
    candidates.push({
      ...base,
      id: wall.id,
      kind: 'wall',
      points: wall.points,
      ...(wall.curve ? { curve: wall.curve } : {}),
      thickness: Math.min(0.1, wall.thickness),
      evidence: `${wall.case} ${wall.evidence}${note(geometry, wall.id)}`,
    })
  for (const opening of geometry.openings)
    candidates.push({
      ...base,
      id: opening.id,
      kind: opening.kind,
      points: [opening.at],
      wallId: opening.wallId,
      evidence: `${opening.case} ${opening.evidence}${note(geometry, opening.id)}`,
    })
  for (const room of geometry.rooms)
    candidates.push({
      ...base,
      id: room.id,
      kind: 'room',
      points: room.points,
      ...(room.name ? { label: room.name } : {}),
      evidence: `${room.case} ${room.evidence}${note(geometry, room.id)}`,
    })
  for (const element of geometry.elements)
    candidates.push({
      ...base,
      id: element.id,
      kind: element.kind === 'column' ? 'column' : element.kind === 'stair' ? 'stair' : 'furniture',
      points: element.points,
      evidence: `${element.case} ${element.evidence}${note(geometry, element.id)}`,
    })
  return candidates.slice(0, vectorCandidateCap)
}
