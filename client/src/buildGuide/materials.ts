import { footingLengthFor, material, type Takeoff } from './takeoff'
import type { MaterialLine } from './types'
import * as a from './assumptions'
import { isTileRoof } from './roofKinds'

/** Quantities behind both the shopping list and the budget. One source, no drift. */
export type MaterialTakeoff = {
  blocks225: number
  blocks150: number
  blockworkBags: number
  blockworkSand: number
  excavation: number
  hardcore: number
  oversite: number
  concreteFootings: number
  concreteRingBeam: number
  concreteColumns: number
  concreteLintels: number
  concreteSlab: number
  formwork: number
  steel: number
  roofTimber: number
  roofCovering: number
  roofKind: 'sheets' | 'tiles'
  plasterArea: number
  plasterBags: number
  plasterSand: number
  screedBags: number
  screedSand: number
  tiles: number
  ceiling: number
  paint: number
  doors: number
  windowArea: number
  electricalPoints: number
  plumbingPoints: number
  septic: number
  tanks: number
  fenceBlocks: number
  fenceColumns: number
  footingLength: number
  cementBags: number
  sand: number
  aggregate: number
}

export function materialTakeoff(t: Takeoff, groundFloorOnGrade: boolean): MaterialTakeoff {
  const blockArea = Math.max(0, t.wallAreaExterior)
  const interiorArea = Math.max(0, t.wallAreaInterior)
  const footing = footingLengthFor(t, groundFloorOnGrade)
  const blocks225 = blockArea * a.BLOCKS_PER_M2 * (1 + a.MASONRY_WASTE)
  const blocks150 = interiorArea * a.BLOCKS_PER_M2 * (1 + a.MASONRY_WASTE)
  const foundationBlocks = footing * a.FOUNDATION_WALL_HEIGHT * a.BLOCKS_PER_M2 * (1 + a.MASONRY_WASTE)
  const allBlocks = blocks225 + blocks150 + foundationBlocks
  const blockworkBags = allBlocks / a.BLOCKS_PER_CEMENT_BAG
  const excavation = footing * (a.FOOTING_WIDTH + a.EXCAVATION_SIDE_CLEARANCE) * a.FOOTING_DIG_DEPTH
  const concreteSlab = groundFloorOnGrade ? t.footprint * a.OVERSITE_DEPTH : 0
  const ringBeamLength = t.exteriorFootingLength * Math.max(1, t.storeys)
  const lintelCount = Math.max(1, t.doors + t.windows)
  const concreteRingBeam = ringBeamLength * a.RING_BEAM_WIDTH * a.RING_BEAM_DEPTH
  const concreteColumns = t.columns * a.COLUMN_SECTION * a.COLUMN_SECTION * 3
  const concreteLintels =
    lintelCount * (a.LINTEL_AVERAGE_SPAN + 2 * a.LINTEL_BEARING) * a.RING_BEAM_WIDTH * a.LINTEL_DEPTH
  const concreteFootings = footing * a.FOOTING_WIDTH * a.FOOTING_CONCRETE_DEPTH + t.columns * 0.6 * 0.6 * 0.25
  const steel =
    ringBeamLength * a.STEEL_KG_PER_M_RING_BEAM +
    footing * a.STEEL_KG_PER_M_FOOTING +
    t.columns * a.STEEL_KG_PER_COLUMN +
    lintelCount * a.STEEL_KG_PER_LINTEL
  const formwork =
    ringBeamLength * 2 * a.RING_BEAM_DEPTH +
    lintelCount * 2 * a.LINTEL_DEPTH * (a.LINTEL_AVERAGE_SPAN + 2 * a.LINTEL_BEARING) +
    t.columns * 4 * a.COLUMN_SECTION * 3
  const plasterArea = t.wallArea * 2
  const plasterBags = plasterArea / a.PLASTER_M2_PER_BAG
  const screedBags = t.floorArea / a.SCREED_M2_PER_BAG
  const screedSand = t.floorArea * a.SCREED_SAND_PER_M2
  const windowArea = t.openingArea - t.doors * 1.8
  const electricalPoints = t.rooms.length * 3 + t.kitchens * 2 + t.bathrooms + 2
  const plumbingPoints = t.bathrooms * 4 + t.kitchens * 2 + 1
  const fenceArea = t.fenceLength * t.fenceHeight
  const cementBags =
    blockworkBags +
    plasterBags +
    screedBags +
    concreteVolume(concreteFootings, concreteRingBeam, concreteColumns, concreteLintels, concreteSlab) * 7
  const sand =
    blockworkBags * a.MORTAR_SAND_PER_BAG +
    plasterBags * a.PLASTER_SAND_PER_BAG +
    screedSand +
    concreteVolume(concreteFootings, concreteRingBeam, concreteColumns, concreteLintels, concreteSlab) * 0.45
  const aggregate =
    concreteVolume(concreteFootings, concreteRingBeam, concreteColumns, concreteLintels, concreteSlab) * 0.85
  return {
    blocks225,
    blocks150,
    blockworkBags,
    blockworkSand: blockworkBags * a.MORTAR_SAND_PER_BAG,
    excavation,
    hardcore: t.footprint * a.HARDCORE_DEPTH,
    oversite: t.footprint,
    concreteFootings,
    concreteRingBeam,
    concreteColumns,
    concreteLintels,
    concreteSlab,
    formwork,
    steel,
    roofTimber: t.roofArea * a.TIMBER_M3_PER_ROOF_M2,
    roofCovering: t.roofArea * (1 + a.ROOF_WASTE),
    roofKind: isTileRoof(t.roofMaterial) ? 'tiles' : 'sheets',
    plasterArea,
    plasterBags,
    plasterSand: plasterBags * a.PLASTER_SAND_PER_BAG,
    screedBags,
    screedSand,
    tiles: t.floorArea * (1 + a.TILE_WASTE),
    ceiling: t.floorArea,
    paint: ((t.wallArea * 2 + t.floorArea) * a.PAINT_COATS) / a.PAINT_M2_PER_LITRE_PER_COAT,
    doors: t.doors,
    windowArea: Math.max(0, windowArea),
    electricalPoints,
    plumbingPoints,
    septic: t.bathrooms > 0 ? 1 : 0,
    tanks: 2,
    fenceBlocks: fenceArea * a.BLOCKS_PER_M2 * (1 + a.MASONRY_WASTE),
    fenceColumns: Math.ceil(t.fenceLength / a.FENCE_BLOCK_COLUMNS_SPACING),
    footingLength: footing,
    cementBags,
    sand,
    aggregate,
  }
}

const concreteVolume = (...parts: number[]) => parts.reduce((sum, part) => sum + part, 0)

export function materialLines(m: MaterialTakeoff): MaterialLine[] {
  return [
    material(
      '9-inch blocks or stone (walls + foundation)',
      m.blocks225 + m.blocks150,
      'pieces',
      'includes 7% breakage allowance',
    ),
    material('Cement (50 kg bags, all uses)', m.cementBags, 'bags'),
    material('Sharp sand', m.sand, 'm³'),
    material('Granite / ballast aggregate', m.aggregate, 'm³'),
    material('Reinforcement steel', m.steel, 'kg', 'ring beam, columns, lintels, footings'),
    material('Roof timber (rafters, purlins, battens)', m.roofTimber, 'm³'),
    material(
      m.roofKind === 'tiles' ? 'Roof tiles' : 'Roof sheets',
      m.roofCovering,
      'm²',
      'includes 7% laps and waste',
    ),
    material('Doors (leaf, frame, ironmongery)', m.doors, 'doors'),
    material('Glazed windows', m.windowArea, 'm²'),
    material('Floor tiles', m.tiles, 'm²', 'includes 5% cutting waste'),
    material('Paint (3 coats, walls and ceiling)', m.paint, 'litres'),
    material('Electrical points (sockets, lights, DB)', m.electricalPoints, 'points'),
    material('Plumbing points (WC, basin, shower, sink)', m.plumbingPoints, 'points'),
    material('Septic tank and soakaway', m.septic, 'system'),
    material('Water tanks (1000 L)', m.tanks, 'tanks'),
    m.fenceBlocks > 0
      ? material('Fence blocks', m.fenceBlocks, 'pieces')
      : material('Fence', 0, 'm', 'no fence in the model'),
    material('Excavation (foundation trenches)', m.excavation, 'm³'),
    material('Hardcore filling under ground slab', m.hardcore, 'm³'),
  ]
}
