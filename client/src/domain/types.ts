import type { ArchitecturalModel } from './buildingSystems'
import type { StairGuide } from './interpretationTypes'
import type { FurnitureObject } from '../furniture/types'
import type { WalkViewpoint } from '../walkthrough/types'
import type { ArchitectureVision } from './architectureTypes'
import type { Calibration, SourceDocument } from './sourceTypes'

export type { Calibration, SourceDocument, SourceUnits } from './sourceTypes'
export type Point = { x: number; z: number }
export type MaterialKey =
  | 'plaster'
  | 'concrete'
  | 'brick'
  | 'timber'
  | 'tile'
  | 'porcelain-tile'
  | 'laminate'
  | 'oak'
  | 'marble'
  | 'carpet'
  | 'polished-concrete'
export type WallCurve = { center: Point; radius: number; startAngle: number; endAngle: number }
export type Wall = {
  id: string
  start: Point
  end: Point
  thickness: number
  height: number
  material: MaterialKey
  color?: string
  kind?: 'exterior' | 'interior' | 'partition'
  curve?: WallCurve
}
export type DoorStyle = 'flush' | 'panel' | 'glazed' | 'double' | 'sectional'
export type Veranda = {
  width: number
  depth: number
  side: 'left' | 'right'
  covered: boolean
  railing: boolean
  roofShape: 'shed' | 'terrace'
  floorMaterial: FloorFinish
}
export type Door = {
  id: string
  wallId: string
  offset: number
  width: number
  height: number
  hinge: 'left' | 'right'
  style?: DoorStyle
  leafStyle?: 'flush' | 'panel' | 'glazed'
  swing?: 'in' | 'out'
  material?: 'timber' | 'metal'
  veranda?: Veranda
}
export type WindowUnit = import('./windowConstruction').WindowConstruction & {
  id: string
  wallId: string
  offset: number
  width: number
  height: number
  sill: number
  frame?: 'aluminium' | 'timber'
  type?: 'fixed' | 'sliding' | 'casement'
  glazing?: 'clear' | 'frosted'
}
export type Passage = { id: string; wallId: string; offset: number; width: number; height: number }
export type Room = {
  id: string
  name: string
  polygon: Point[]
  material: MaterialKey
  ceilingHeight?: number
  category?: string
}
export type SlabMaterial = 'reinforced-concrete' | 'concrete' | 'timber' | 'steel-deck'
export type FloorFinish =
  'concrete' | 'polished-concrete' | 'tile' | 'porcelain-tile' | 'marble' | 'timber' | 'laminate' | 'carpet'
export type SlabOpening = { id: string; polygon: Point[]; kind: 'stair' | 'shaft' | 'void' }
export type Slab = {
  id: string
  polygon: Point[]
  thickness: number
  elevation: number
  structuralMaterial: SlabMaterial
  finishMaterial: FloorFinish
  color?: string
  textureScale?: number
  openings: SlabOpening[]
  autoFromWalls?: boolean
}
export type Column = {
  id: string
  position: Point
  shape: 'rectangular' | 'circular'
  width: number
  depth: number
  diameter: number
  height: number
  material: 'concrete' | 'steel' | 'timber'
  rotation?: number
}
export type Stair = {
  id: string
  fromLevelId: string
  toLevelId: string
  start: Point
  direction: number
  form: 'straight' | 'L' | 'U'
  width: number
  riserHeight: number
  treadDepth: number
  landingLength: number
  openingId?: string
  guideId?: string
}
export type Ramp = {
  id: string
  start: Point
  end: Point
  width: number
  thickness: number
  startElevation: number
  endElevation: number
  material: SlabMaterial
}
export type SeatingSection = {
  id: string
  name: string
  start: Point
  end: Point
  outward: Point
  rows: number
  seatsPerRow: number
  rowDepth: number
  rowRise: number
  baseElevation: number
  seatColor: string
  aisle?: boolean
  rowWidthGrowth?: number
}
export type BeamProfile =
  | 'rectangular'
  | 'square'
  | 'circular'
  | 'i-section'
  | 't-section'
  | 'channel'
  | 'hollow-rectangular'
  | 'hollow-square'
  | 'hollow-circular'

export type ColumnProfile =
  | 'rectangular'
  | 'square'
  | 'circular'
  | 'i-section'
  | 't-section'
  | 'channel'
  | 'hollow-rectangular'
  | 'hollow-square'
  | 'hollow-circular'

export type FoundationType = 'strip' | 'pad' | 'raft' | 'pile-cap' | 'pier'

export type ComponentKind =
  // Structural
  | 'beam'
  | 'column'
  | 'lintel'
  | 'structural-frame'
  | 'foundation'
  | 'footing'
  | 'brace'
  // Architectural & Exterior
  | 'parapet'
  | 'cantilever'
  | 'balcony'
  | 'roof-overhang'
  | 'fascia'
  | 'soffit'
  | 'canopy'
  | 'awning'
  | 'pergola'
  | 'sunshade'
  | 'louvers'
  | 'architectural-screen'
  // Circulation
  | 'straight-stair'
  | 'l-stair'
  | 'u-stair'
  | 'spiral-stair'
  | 'stair-landing'
  | 'ramp'
  // Site & External
  | 'retaining-wall'
  | 'boundary-wall'
  | 'fence'
  | 'gate'
  | 'porch'
  | 'external-platform'
  | 'entrance-steps'

export type BeamProfileType = BeamProfile
export type ColumnProfileType = ColumnProfile
export type FoundationTypeType = FoundationType
export type StairForm = 'straight' | 'L' | 'U' | 'spiral'

export type ComponentMaterial =
  | 'concrete'
  | 'reinforced-concrete'
  | 'steel'
  | 'timber'
  | 'steel-galvanized'
  | 'aluminium'
  | 'glass'
  | 'masonry'
  | 'stone'
  | 'composite'

export type AttachmentType = 'fixed' | 'pinned' | 'roller' | 'welded' | 'bolted' | 'none'

export type ComponentRelationship = {
  targetId: string
  targetKind: 'wall' | 'column' | 'beam' | 'slab' | 'opening' | 'level'
  attachmentType: AttachmentType
  offset?: number
  constraints?: string[]
}

export interface ArchitecturalComponent {
  id: string
  kind: ComponentKind
  name: string
  levelId: string
  // Geometry
  start: Point
  end?: Point
  position?: Point
  rotation?: number
  elevation: number
  // Dimensions
  length?: number
  width: number
  height: number
  depth?: number
  // Profile & Profile-specific dimensions
  profile?: BeamProfile | ColumnProfile
  flangeWidth?: number
  flangeThickness?: number
  webThickness?: number
  innerWidth?: number
  innerHeight?: number
  diameter?: number
  innerDiameter?: number
  // Stair-specific
  form?: 'straight' | 'L' | 'U' | 'spiral'
  riserHeight?: number
  treadDepth?: number
  landingLength?: number
  landingWidth?: number
  riserCount?: number
  fromLevelId?: string
  toLevelId?: string
  // Foundation-specific
  foundationType?: FoundationType
  thickness?: number
  // Ramp-specific
  startElevation?: number
  endElevation?: number
  // Relationships
  relationships?: ComponentRelationship[]
  // Properties
  material: ComponentMaterial
  color?: string
  visible?: boolean
  locked?: boolean
  // Metadata
  createdAt: number
  updatedAt: number
  // Preview/Placement state
  isPreview?: boolean
  previewStart?: Point
  previewEnd?: Point
}

export type ArchitecturalDetail = {
  id: string
  name: string
  kind: 'railing' | 'screen' | 'fin' | 'canopy' | 'parapet' | 'pergola' | 'arch'
  start: Point
  end: Point
  baseElevation: number
  height: number
  depth: number
  spacing: number
  material: 'concrete' | 'steel' | 'timber' | 'glass'
  color?: string
}
export type RoofShape =
  | 'hidden'
  | 'gable'
  | 'hip'
  | 'shed'
  | 'mansard'
  | 'butterfly'
  | 'terrace'
  | 'cross-gable'
  | 'cross-hip'
  | 'arena-vault'
export type RoofMaterial =
  | 'concrete'
  | 'standing-seam'
  | 'corrugated'
  | 'concrete-tile'
  | 'long-span-metal'
  | 'stone-coated-metal'
  | 'clay-tile'
  | 'shingle'
  | 'membrane'
  | 'glass'
export type Roof = {
  shape: RoofShape
  material: RoofMaterial
  color: string
  pitch: number
  overhang: number
  ridgeDirection?: 'auto' | 'x' | 'z'
  fasciaDepth?: number
  fasciaThickness?: number
  elevationOffset?: number
}
export type RoofSection = {
  id: string
  name: string
  levelId: string
  footprint: Point[]
  voids?: Point[][]
  topHeight?: number
  followFootprint?: boolean
  framingSpacing?: number
  automatic?: boolean
  roof: Roof
}
export const defaultRoof: Roof = {
  shape: 'hip',
  material: 'standing-seam',
  color: '#5e6970',
  pitch: 24,
  overhang: 0.45,
  fasciaThickness: 0.045,
}
export type FenceMaterial = 'timber' | 'metal' | 'concrete' | 'brick'
export type SiteFenceGate = {
  id: string
  kind: 'pedestrian' | 'vehicle'
  segmentId: string
  offset: number
  width: number
  height: number
  material?: FenceMaterial
  color?: string
}
export type SiteFenceSegment = {
  id: string
  start: Point
  end: Point
  height: number
  thickness: number
  material?: FenceMaterial
  color?: string
}
export type SiteFence = {
  id: string
  name: string
  height: number
  thickness: number
  material: FenceMaterial
  segments: SiteFenceSegment[]
  gates: SiteFenceGate[]
  enabled?: boolean
  color?: string
  boundary?: Point[]
  mode?: 'automatic' | 'manual'
  setbacks?: { front: number; rear: number; left: number; right: number }
}
export type Level = {
  id: string
  name: string
  elevation: number
  floorToFloorHeight?: number
  visible?: boolean
  locked?: boolean
  walls: Wall[]
  doors: Door[]
  windows: WindowUnit[]
  passages?: Passage[]
  rooms: Room[]
  slabThickness: number
  slabs?: Slab[]
  autoSlab?: boolean
  columns?: Column[]
  stairs?: Stair[]
  ramps?: Ramp[]
  seatingSections?: SeatingSection[]
  details?: ArchitecturalDetail[]
  components?: ArchitecturalComponent[]
  stairGuides?: StairGuide[]
  furniture?: FurnitureObject[]
  sourceId?: string
  calibration?: Calibration
  alignment?: Point
  roof?: Roof
  autoRoof?: boolean
}
export type Building = {
  systems?: ArchitecturalModel
  id: string
  name: string
  levels: Level[]
  roof?: Roof
  roofSections?: RoofSection[]
  siteFence?: SiteFence
  walkViewpoints?: WalkViewpoint[]
  architecture?: ArchitectureVision
  designReference?: { assetId: string; name: string }
}
export type InterpretationRecord = {
  origin: 'detected' | 'inferred' | 'user-selected'
  confirmedFields: string[]
  sourceId?: string
  analysisId?: string
  candidateId?: string
  inferredFields?: string[]
  evidence?: string
  assumptions?: string[]
}
export type ProjectFeatureDecision = {
  key: string
  sourceId: string
  featureId: string
  category: string
  subtype?: string
  sourceBounds?: { x: number; y: number; width: number; height: number }
  decision: 'confirm' | 'modify' | 'reject'
  note?: string
  analysisId?: string
  model?: string
  promptVersion?: number
  pipelineVersion?: number
  reviewedAt?: number
  /** Corrections are review evidence, not automatically verified training labels. */
  verified?: boolean
}
export type Project = {
  id: string
  name: string
  modified: number
  buildings: Building[]
  sources: SourceDocument[]
  calibration?: Calibration
  units: 'm' | 'cm' | 'mm'
  interpretation?: Record<string, InterpretationRecord>
  featureDecisions?: ProjectFeatureDecision[]
  /** The user's answers for the optional build guide (location, site, quality). */
  buildPlan?: import('../buildGuide/types').BuildPlan
}
export type EntityKind =
  | 'architecture'
  | 'wall'
  | 'door'
  | 'window'
  | 'passage'
  | 'room'
  | 'slab'
  | 'column'
  | 'stair'
  | 'ramp'
  | 'seating'
  | 'detail'
  | 'fence'
  | 'furniture'
  | 'component'
export type Selection = { kind: EntityKind; id: string; floorIndex?: number } | null
export const uid = (prefix: string) => `${prefix}_${crypto.randomUUID()}`
export const levelOf = (project: Project) => project.buildings[0].levels[0]
export const activeLevel = (project: Project, id: string | null) =>
  project.buildings[0].levels.find((level) => level.id === id) || levelOf(project)
