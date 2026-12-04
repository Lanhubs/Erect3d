import type {
  ClassifiedElement,
  ClassifiedOpening,
  ClassifiedRoom,
  ClassifiedText,
  ClassifiedWall,
} from './classification'
import type { VectorAmbiguity } from './ambiguity'
import type { CadBounds, CadPoint } from './types'
import type { IgnoredEntry } from './ignore'
import type { ScaleReading } from './scale'
import { pageLayout } from './layout'
import { manifestBounds, maxVectorPoints, vectorManifest, type VectorManifest } from './vector-manifest'

export type ManifestInput = {
  page: number
  pages: number
  bounds: CadBounds
  walls: ClassifiedWall[]
  openings: ClassifiedOpening[]
  rooms: ClassifiedRoom[]
  elements: ClassifiedElement[]
  texts: ClassifiedText[]
  ignored: IgnoredEntry[]
  ambiguities: VectorAmbiguity[]
  scale: ScaleReading
  longSide?: number
}

/**
 * The manifest bounds how many points one shape may carry, so a drawing whose curves tessellate
 * into tens of thousands of points is sampled evenly down to that bound. Both ends are kept, so
 * an open shape still starts and ends where it did.
 */
function bounded(points: CadPoint[]): CadPoint[] {
  if (points.length <= maxVectorPoints) return points
  const out: CadPoint[] = []
  for (let index = 0; index < maxVectorPoints; index++) {
    out.push(points[Math.round((index * (points.length - 1)) / (maxVectorPoints - 1))])
  }
  return out
}

/**
 * The manifest bounds how much of each family it carries. A drawing that states more than that is
 * read with the excess dropped rather than refused, because the raster still shows the whole
 * drawing, and what was dropped is recorded so it does not disappear quietly.
 */
function capped<T>(items: T[], limit: number, kind: string, notes: IgnoredEntry[]): T[] {
  if (items.length <= limit) return items
  notes.push({
    kind: `${kind} over the manifest bound`,
    count: items.length - limit,
    evidence: `the drawing states ${items.length} ${kind} and the manifest carries ${limit}`,
  })
  return items.slice(0, limit)
}

/**
 * Turns the classified drawing into the manifest the interpreter reads. The page is the one the
 * rasteriser draws, so a vector wall lands on exactly the line the raster shows.
 */
export function buildManifest(input: ManifestInput): VectorManifest {
  const page = pageLayout(input.bounds, input.longSide),
    metres = input.scale.metresPerUnit
  const width = (units: number) => Math.min(1, Math.max(1e-4, (units * page.pixelsPerUnit) / page.width))
  const inMetres = (units: number) => (metres === null ? null : units * metres)

  const curveOf = (wall: ClassifiedWall) => {
    if (!wall.curve) return undefined
    const centre = page.toNormalized(wall.curve.centre),
      first = page.toNormalized(wall.points[0]),
      last = page.toNormalized(wall.points[wall.points.length - 1])
    return {
      center: centre,
      radius: width(wall.curve.radius),
      startAngle: Math.atan2(first.y - centre.y, first.x - centre.x),
      endAngle: Math.atan2(last.y - centre.y, last.x - centre.x),
    }
  }

  const notes: IgnoredEntry[] = []
  const walls = capped(input.walls, manifestBounds.walls, 'walls', notes),
    openings = capped(input.openings, manifestBounds.openings, 'openings', notes),
    rooms = capped(input.rooms, manifestBounds.rooms, 'rooms', notes),
    elements = capped(input.elements, manifestBounds.elements, 'elements', notes),
    texts = capped(input.texts, manifestBounds.texts, 'texts', notes),
    ignored = [...input.ignored.slice(0, Math.max(0, manifestBounds.ignored - notes.length)), ...notes]

  return vectorManifest.parse({
    version: 1,
    page: input.page,
    pages: input.pages,
    units: input.scale.units,
    unitsOrigin: input.scale.unitsOrigin,
    metresPerUnit: metres,
    annotatedScale: input.scale.annotatedScale,
    warnings: input.scale.warnings,
    walls: walls.map((wall) => ({
      id: wall.id,
      case: wall.case,
      points: bounded(wall.points).map((point) => page.toNormalized(point)),
      thickness: width(wall.thickness),
      thicknessMetres: inMetres(wall.thickness),
      closed: wall.closed,
      curve: curveOf(wall),
      evidence: wall.evidence,
      confidence: wall.confidence,
    })),
    openings: openings.map((opening) => ({
      id: opening.id,
      case: opening.case,
      kind: opening.kind,
      wallId: opening.wallId,
      at: page.toNormalized(opening.at),
      width: width(opening.width),
      widthMetres: inMetres(opening.width),
      height: opening.height,
      sill: opening.sill,
      axis: opening.axis,
      evidence: opening.evidence,
      confidence: opening.confidence,
    })),
    rooms: rooms.map((room) => ({
      id: room.id,
      case: room.case,
      name: room.name,
      points: bounded(room.points).map((point) => page.toNormalized(point)),
      evidence: room.evidence,
      confidence: room.confidence,
    })),
    elements: elements.map((element) => ({
      id: element.id,
      case: element.case,
      kind: element.kind,
      points: bounded(element.points).map((point) => page.toNormalized(point)),
      evidence: element.evidence,
      confidence: element.confidence,
    })),
    texts: texts.map((text) => ({
      id: text.id,
      text: text.text,
      at: page.toNormalized(text.at),
      evidence: text.evidence,
    })),
    ignored,
    ambiguities: input.ambiguities,
  })
}
