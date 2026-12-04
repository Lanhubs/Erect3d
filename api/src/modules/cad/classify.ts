import type { CadEntity } from './dxf-geometry'
import type { ClassifiedElement, ClassifiedRoom, ClassifiedText, ClassifiedWall } from './classification'
import { AmbiguityLedger, pairedBandAmbiguity, singleStrokeAmbiguity } from './ambiguity'
import { curvedWalls } from './curved-walls'
import { columnShapes, furniture, furnitureKind, stairBlocks, stairs } from './elements'
import { extentHeight, extentOf, extentWidth, type Extent } from './measure'
import { ignoreSheetContent, planExtent, projectSolids } from './ignore'
import { buildManifest } from './manifest'
import { bandWindows, blockOpenings, nestedWindows, swingOpenings, windowOpenings } from './openings'
import { gapOpenings } from './opening-gaps'
import { normalisedLayers } from './layer-roles'
import { nestedPairs, pairedBands } from './paired-bands'
import { resolveScale } from './scale'
import { segment, type Layout } from './segment'
import { filledBands, mergeCollinear, segmentsOf, singleWalls } from './wall-bands'
import { rooms as roomCandidates } from './rooms'
import type { VectorManifest } from './vector-manifest'

export type ClassifyOptions = {
  header: Record<string, unknown>
  layers: string[]
  longSide?: number
}

export type ClassifiedDrawing = {
  layouts: Layout[]
  manifests: VectorManifest[]
}

/** Splits the sheet into the plans it holds and reads each one. */
export function classifyDrawing(entities: CadEntity[], options: ClassifyOptions): ClassifiedDrawing {
  const layouts = segment(entities)
  const manifests = layouts.map((layout) => classifyLayout(layout, layouts.length, options))
  return { layouts, manifests }
}

/** The edges of a closed shape, which is how a single-line outline becomes its walls. */
function outlineSegments(entity: CadEntity) {
  const out = []
  for (let index = 0; index < entity.points.length; index++) {
    const from = entity.points[index],
      to = entity.points[(index + 1) % entity.points.length]
    out.push({ from, to, entity })
  }
  return out
}

/** How much of the plan a closed shape covers; a shape that covers it is the envelope. */
function shareOfPlan(entity: CadEntity, core: Extent | null) {
  if (!core) return 0
  const box = extentOf(entity.points)
  if (!box) return 0
  const area = extentWidth(core) * extentHeight(core)
  if (!(area > 0)) return 0
  return (extentWidth(box) * extentHeight(box)) / area
}

const textOf = (entity: CadEntity): ClassifiedText[] =>
  entity.text === undefined || !entity.textAt
    ? []
    : [
        {
          id: '',
          text: entity.text,
          at: entity.textAt,
          evidence: `text on layer ${entity.layer || 'unnamed'}`,
        },
      ]

export function classifyLayout(layout: Layout, pages: number, options: ClassifyOptions): VectorManifest {
  const ledger = new AmbiguityLedger()
  const entities = layout.entities
  const core = planExtent(entities)
  const sheet = ignoreSheetContent(entities, core)
  const ignored = sheet.ignored
  const kept = projectSolids(sheet.kept, ignored)

  const extent = core ? Math.max(extentWidth(core), extentHeight(core)) : 1
  const context = { extent }
  const planArea = core ? extentWidth(core) * extentHeight(core) : 0

  const texts = kept.flatMap(textOf)
  const curves = kept.filter((entity) => entity.curved && !entity.closed)
  const shapes = kept.filter((entity) => entity.closed && entity.points.length >= 3)

  const bands = filledBands(shapes, context)
  const bandEntities = new Set(bands.map((band) => band.entity))
  const furnitureEntities = new Set(kept.filter((entity) => furnitureKind(entity)))
  const columnCandidates = columnShapes(
    shapes.filter((entity) => !bandEntities.has(entity) && !furnitureEntities.has(entity)),
    extent,
    planArea,
  )
  const columnEntities = new Set(columnCandidates.map((column) => column.entity))
  const remaining = shapes.filter(
    (entity) => !bandEntities.has(entity) && !furnitureEntities.has(entity) && !columnEntities.has(entity),
  )

  // A closed shape that covers the plan is the building envelope rather than a room.
  const envelope = remaining.filter((entity) => shareOfPlan(entity, core) >= 0.7)
  const envelopeEntities = new Set(envelope)
  const roomShapes = remaining.filter((entity) => !envelopeEntities.has(entity))

  const openSegments = mergeCollinear(
    kept.filter((entity) => !entity.closed && !entity.curved).flatMap(segmentsOf),
  )
  const paired = pairedBands(openSegments, context),
    nested = nestedPairs(paired.pairs),
    wallPairs = paired.pairs.filter((_, index) => !nested.has(index)),
    pairedIds = new Set(paired.pairs.flatMap((pair) => pair.used)),
    loose = openSegments.filter((_, index) => !pairedIds.has(index)),
    stated = bands.length > 0 || wallPairs.length > 0
  const outlineEdges = stated ? [] : envelope.flatMap(outlineSegments)
  const measured = [...bands.map((band) => band.wall), ...wallPairs.map((pair) => pair.wall)],
    banded = bandWindows(loose, measured, { extent, walls: measured })

  const walls: ClassifiedWall[] = [
    ...measured,
    ...singleWalls(
      [...loose.filter((segment) => !banded.inside.includes(segment)), ...outlineEdges],
      context,
    ),
  ]
  walls.forEach((wall, index) => (wall.id = `vx_w_${index + 1}`))
  for (const pair of wallPairs) ledger.add(pairedBandAmbiguity(pair.wall.id, pair.wall.thickness))

  const swings = swingOpenings(curves, { extent, walls })
  const arcs = curvedWalls(swings.unattached, extent)
  arcs.forEach((arc, index) => (arc.wall.id = `vx_w_${walls.length + index + 1}`))
  walls.push(...arcs.map((arc) => arc.wall))
  const arcEntities = new Set(arcs.map((arc) => arc.entity))
  for (const entity of swings.unattached)
    if (!arcEntities.has(entity))
      ignored.push({
        kind: 'unattached swing',
        count: 1,
        evidence: `arc on layer ${entity.layer || 'unnamed'} touches no wall`,
      })

  const openings = [
    ...swings.openings,
    ...blockOpenings(kept, { extent, walls }),
    ...gapOpenings(walls, { extent, walls }),
    ...windowOpenings(banded.windows),
    ...nestedWindows(paired.pairs, nested),
  ]
  openings.forEach((opening, index) => (opening.id = `vx_o_${index + 1}`))

  const scale = resolveScale({
    header: options.header,
    texts: texts.map((text) => text.text),
    wallThicknesses: walls.filter((wall) => wall.measured).map((wall) => wall.thickness),
    openingWidths: openings.map((opening) => opening.width),
    extent,
  })
  const nominal = scale.metresPerUnit ? 0.2 / scale.metresPerUnit : extent * 0.004
  for (const wall of walls) if (!wall.measured) wall.thickness = nominal
  if (walls.some((wall) => !wall.measured)) ledger.add(singleStrokeAmbiguity())

  const readRooms = roomCandidates(roomShapes, texts)
  for (const ambiguity of readRooms.ambiguities) ledger.add(ambiguity)

  const elements: ClassifiedElement[] = [
    ...furniture(kept),
    ...columnCandidates.map((column) => column.element),
    ...stairs(openSegments, extent),
    ...stairBlocks(kept),
  ]
  elements.forEach((element, index) => (element.id = `vx_e_${index + 1}`))
  const roomList: ClassifiedRoom[] = readRooms.rooms
  roomList.forEach((room, index) => (room.id = `vx_r_${index + 1}`))
  texts.forEach((text, index) => (text.id = `vx_t_${index + 1}`))

  if (normalisedLayers(options.layers)) scale.warnings.push('layers-normalized')

  return buildManifest({
    page: layout.index,
    pages,
    bounds: layout.bounds,
    walls,
    openings,
    rooms: roomList,
    elements,
    texts,
    ignored,
    ambiguities: ledger.list(),
    scale,
    longSide: options.longSide,
  })
}

/** The layers a drawing carries, for the profile the reader reports. */
export const layerNames = (entities: CadEntity[]) => [
  ...new Set(entities.map((entity) => entity.layer).filter(Boolean)),
]
