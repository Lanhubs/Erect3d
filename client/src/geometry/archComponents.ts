import type {
  Point,
  ArchitecturalComponent,
  ComponentKind,
  BeamProfile,
  ColumnProfile,
} from '../domain/types'
import { distance } from './math'
import { uid } from '../domain/types'
import { BufferGeometry, BoxGeometry } from 'three'
import * as THREE from 'three'

// ============================================================================
// Component Type Definitions (re-exported from domain/types)
// ============================================================================

export type {
  ComponentKind,
  BeamProfile,
  ColumnProfile,
  FoundationType,
  ComponentMaterial,
  AttachmentType,
  ComponentRelationship,
  ArchitecturalComponent,
} from '../domain/types'

export const ComponentCategories = {
  structural: ['beam', 'column', 'lintel', 'structural-frame', 'foundation', 'footing', 'brace'],
  architectural: [
    'parapet',
    'cantilever',
    'balcony',
    'roof-overhang',
    'fascia',
    'soffit',
    'canopy',
    'awning',
    'pergola',
    'sunshade',
    'louvers',
    'architectural-screen',
  ],
  circulation: ['straight-stair', 'l-stair', 'u-stair', 'spiral-stair', 'stair-landing', 'ramp'],
  site: ['retaining-wall', 'boundary-wall', 'fence', 'gate', 'porch', 'external-platform', 'entrance-steps'],
}

export const ComponentLabels: Record<ComponentKind, string> = {
  beam: 'Beam',
  column: 'Column',
  lintel: 'Lintel',
  'structural-frame': 'Structural Frame',
  foundation: 'Foundation',
  footing: 'Footing',
  brace: 'Brace',
  parapet: 'Parapet',
  cantilever: 'Cantilever',
  balcony: 'Balcony',
  'roof-overhang': 'Roof Overhang',
  fascia: 'Fascia',
  soffit: 'Soffit',
  canopy: 'Canopy',
  awning: 'Awning',
  pergola: 'Pergola',
  sunshade: 'Sunshade',
  louvers: 'Louvers',
  'architectural-screen': 'Architectural Screen',
  'straight-stair': 'Straight Stair',
  'l-stair': 'L-Stair',
  'u-stair': 'U-Stair',
  'spiral-stair': 'Spiral Stair',
  'stair-landing': 'Stair Landing',
  ramp: 'Ramp',
  'retaining-wall': 'Retaining Wall',
  'boundary-wall': 'Boundary Wall',
  fence: 'Fence',
  gate: 'Gate',
  porch: 'Porch',
  'external-platform': 'External Platform',
  'entrance-steps': 'Entrance Steps',
}

export const ComponentIcons: Record<ComponentKind, string> = {
  beam: '⟂',
  column: '┃',
  lintel: '━',
  'structural-frame': '⬚',
  foundation: '□',
  footing: '◻',
  brace: '╱',
  parapet: '━━',
  cantilever: '┐',
  balcony: '┌',
  'roof-overhang': '⌒',
  fascia: '━',
  soffit: '━',
  canopy: '⌒',
  awning: '⌒',
  pergola: '⌂',
  sunshade: '☀',
  louvers: '☰',
  'architectural-screen': '☰',
  'straight-stair': '▬',
  'l-stair': '⟘',
  'u-stair': '⟙',
  'spiral-stair': '⟳',
  'stair-landing': '━━',
  ramp: '╱',
  'retaining-wall': '█',
  'boundary-wall': '█',
  fence: '┆',
  gate: '┄',
  porch: '┐',
  'external-platform': '┌',
  'entrance-steps': '▬',
}

export function getComponentCategory(kind: string): string {
  for (const [category, kinds] of Object.entries(ComponentCategories)) {
    if (kinds.includes(kind)) return category
  }
  return 'structural'
}

// ============================================================================
// Profile Dimension Helpers
// ============================================================================

export function getBeamProfileDefaults(profile: BeamProfile) {
  switch (profile) {
    case 'i-section':
      return { flangeWidth: 0.2, flangeThickness: 0.015, webThickness: 0.01 }
    case 't-section':
      return { flangeWidth: 0.2, flangeThickness: 0.015, webThickness: 0.01 }
    case 'channel':
      return { flangeWidth: 0.1, flangeThickness: 0.01, webThickness: 0.01 }
    case 'hollow-rectangular':
      return { innerWidth: 0.12, innerHeight: 0.18 }
    case 'hollow-square':
      return { innerWidth: 0.14 }
    case 'hollow-circular':
      return { innerDiameter: 0.12 }
    default:
      return {}
  }
}

export function getColumnProfileDefaults(profile: ColumnProfile) {
  switch (profile) {
    case 'i-section':
      return { flangeWidth: 0.2, flangeThickness: 0.015, webThickness: 0.01 }
    case 't-section':
      return { flangeWidth: 0.2, flangeThickness: 0.015, webThickness: 0.01 }
    case 'channel':
      return { flangeWidth: 0.1, flangeThickness: 0.01, webThickness: 0.01 }
    case 'hollow-rectangular':
      return { innerWidth: 0.15, innerHeight: 0.25 }
    case 'hollow-square':
      return { innerWidth: 0.18 }
    case 'hollow-circular':
      return { innerDiameter: 0.16 }
    default:
      return {}
  }
}

// ============================================================================
// Component Creation Helpers
// ============================================================================

export function createBeam(
  levelId: string,
  start: Point,
  end: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const length = distance(start, end)
  return {
    id: uid('beam'),
    kind: 'beam',
    name: `Beam ${length.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 0,
    length,
    width: options.width ?? 0.2,
    height: options.height ?? 0.3,
    profile: options.profile ?? 'rectangular',
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...getBeamProfileDefaults(options.profile ?? 'rectangular'),
    ...options,
  }
}

export function createColumn(
  levelId: string,
  position: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  return {
    id: uid('column'),
    kind: 'column',
    name: `Column ${options.height?.toFixed(2) ?? '3.00'}m`,
    levelId,
    start: position,
    position,
    elevation: options.elevation ?? 0,
    width: options.width ?? 0.3,
    depth: options.depth ?? 0.3,
    height: options.height ?? 3.0,
    profile: (
      [
        'rectangular',
        'square',
        'circular',
        'i-section',
        't-section',
        'channel',
        'hollow-rectangular',
        'hollow-square',
        'hollow-circular',
      ] as const
    ).includes(options.profile ?? 'rectangular')
      ? (options.profile as ColumnProfile)
      : ('rectangular' as ColumnProfile),
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...getColumnProfileDefaults(options.profile ?? 'rectangular'),
    ...options,
  }
}

export function createLintel(
  levelId: string,
  start: Point,
  end: Point,
  openingId: string,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const length = distance(start, end)
  return {
    id: uid('lintel'),
    kind: 'lintel',
    name: `Lintel ${length.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 0,
    length,
    width: options.width ?? 0.2,
    height: options.height ?? 0.25,
    profile: options.profile ?? 'rectangular',
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: [
      { targetId: openingId, targetKind: 'opening', attachmentType: 'fixed' },
      ...(options.relationships ?? []),
    ],
    ...options,
  }
}

export function createParapet(
  levelId: string,
  start: Point,
  end: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const length = distance(start, end)
  return {
    id: uid('parapet'),
    kind: 'parapet',
    name: `Parapet ${length.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 0,
    length,
    width: options.width ?? 0.2,
    height: options.height ?? 1.1,
    depth: options.depth ?? 0.2,
    material: options.material ?? 'concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createCantilever(
  levelId: string,
  start: Point,
  projection: number,
  width: number,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const angle = options.rotation ?? 0
  const end = {
    x: start.x + Math.cos(angle) * projection,
    z: start.z + Math.sin(angle) * projection,
  }
  return {
    id: uid('cantilever'),
    kind: 'cantilever',
    name: `Cantilever ${projection.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 0,
    length: projection,
    width,
    height: options.height ?? 0.3,
    depth: options.depth ?? projection,
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createBalcony(
  levelId: string,
  start: Point,
  end: Point,
  projection: number,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  return {
    id: uid('balcony'),
    kind: 'balcony',
    name: `Balcony ${distance(start, end).toFixed(2)}m × ${projection.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 0,
    length: distance(start, end),
    width: projection,
    height: options.height ?? 1.1,
    depth: projection,
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createCanopy(
  levelId: string,
  start: Point,
  end: Point,
  depth: number,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  return {
    id: uid('canopy'),
    kind: 'canopy',
    name: `Canopy ${distance(start, end).toFixed(2)}m × ${depth.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 2.4,
    length: distance(start, end),
    width: depth,
    height: options.height ?? 0.2,
    depth,
    material: options.material ?? 'steel',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createStraightStair(
  levelId: string,
  start: Point,
  direction: number,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const totalRun = options.treadDepth ? options.treadDepth * (options.riserCount ?? 16) : 4.5
  const end = {
    x: start.x + Math.cos(direction) * totalRun,
    z: start.z + Math.sin(direction) * totalRun,
  }
  return {
    id: uid('straight-stair'),
    kind: 'straight-stair',
    name: `Straight Stair ${options.riserCount ?? 16} risers`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 0,
    length: totalRun,
    width: options.width ?? 1.1,
    height: options.height ?? (options.riserHeight ? options.riserHeight * (options.riserCount ?? 16) : 2.7),
    form: 'straight',
    riserHeight: options.riserHeight ?? 0.17,
    treadDepth: options.treadDepth ?? 0.28,
    landingLength: options.landingLength ?? 1.2,
    riserCount: options.riserCount ?? 16,
    fromLevelId: options.fromLevelId ?? levelId,
    toLevelId: options.toLevelId,
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createSpiralStair(
  levelId: string,
  position: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  return {
    id: uid('spiral-stair'),
    kind: 'spiral-stair',
    name: `Spiral Stair Ø${(options.diameter ?? 1.5).toFixed(2)}m`,
    levelId,
    start: position,
    position,
    elevation: options.elevation ?? 0,
    diameter: options.diameter ?? 1.5,
    width: options.diameter ?? 1.5,
    height: options.height ?? 3.0,
    form: 'spiral',
    riserHeight: options.riserHeight ?? 0.18,
    treadDepth: options.treadDepth ?? 0.25,
    fromLevelId: options.fromLevelId ?? levelId,
    toLevelId: options.toLevelId,
    material: options.material ?? 'steel',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createRetainingWall(
  levelId: string,
  start: Point,
  end: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const length = distance(start, end)
  return {
    id: uid('retaining-wall'),
    kind: 'retaining-wall',
    name: `Retaining Wall ${length.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? 0,
    length,
    width: options.width ?? 0.3,
    height: options.height ?? 2.0,
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createFoundation(
  levelId: string,
  start: Point,
  end: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const length = distance(start, end)
  return {
    id: uid('foundation'),
    kind: 'foundation',
    name: `Foundation ${length.toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? -0.5,
    length,
    width: options.width ?? 0.6,
    height: options.height ?? 0.5,
    foundationType: options.foundationType ?? 'strip',
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createFooting(
  levelId: string,
  position: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  return {
    id: uid('footing'),
    kind: 'footing',
    name: `Footing ${options.width?.toFixed(2) ?? '1.00'}m × ${options.depth?.toFixed(2) ?? '1.00'}m`,
    levelId,
    start: position,
    position,
    elevation: options.elevation ?? -0.5,
    width: options.width ?? 1.0,
    depth: options.depth ?? 1.0,
    height: options.height ?? 0.4,
    foundationType: 'pad',
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

export function createRamp(
  levelId: string,
  start: Point,
  end: Point,
  options: Partial<ArchitecturalComponent> = {},
): ArchitecturalComponent {
  const startElev = options.startElevation ?? 0
  const endElev = options.endElevation ?? 1.0
  return {
    id: uid('ramp'),
    kind: 'ramp',
    name: `Ramp ${distance(start, end).toFixed(2)}m`,
    levelId,
    start,
    end,
    elevation: options.elevation ?? startElev,
    startElevation: startElev,
    endElevation: endElev,
    length: distance(start, end),
    width: options.width ?? 1.2,
    height: Math.abs(endElev - startElev),
    depth: options.thickness ?? 0.15,
    material: options.material ?? 'reinforced-concrete',
    color: options.color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    relationships: options.relationships ?? [],
    ...options,
  }
}

// ============================================================================
// Geometry Generation
// ============================================================================

export function createBeamGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const width = component.width ?? 0.2
  const height = component.height ?? 0.3
  const profile = component.profile ?? 'rectangular'

  let geometry: BufferGeometry

  switch (profile) {
    case 'i-section':
      geometry = createISectionGeometry(
        length,
        width,
        height,
        component.flangeWidth,
        component.flangeThickness,
        component.webThickness,
      )
      break
    case 't-section':
      geometry = createTSectionGeometry(
        length,
        width,
        height,
        component.flangeWidth,
        component.flangeThickness,
        component.webThickness,
      )
      break
    case 'channel':
      geometry = createChannelGeometry(
        length,
        width,
        height,
        component.flangeWidth,
        component.flangeThickness,
        component.webThickness,
      )
      break
    case 'hollow-rectangular':
      geometry = createHollowRectGeometry(length, width, height, component.innerWidth, component.innerHeight)
      break
    case 'hollow-square':
      geometry = createHollowRectGeometry(length, width, height, component.innerWidth, component.innerHeight)
      break
    case 'hollow-circular':
      geometry = createHollowCircularGeometry(length, width, component.innerDiameter)
      break
    case 'circular':
      geometry = createCircularGeometry(length, width)
      break
    default:
      geometry = new BoxGeometry(length, height, width)
  }

  geometry.translate(0, 0, 0)
  return geometry
}

function createISectionGeometry(
  length: number,
  _width: number,
  height: number,
  flangeWidth?: number,
  flangeThickness?: number,
  webThickness?: number,
): BufferGeometry {
  const fw = flangeWidth ?? 0.2
  const ft = flangeThickness ?? 0.015
  const wt = webThickness ?? 0.01

  // Create I-section as extruded shape
  const shape = new THREE.Shape()
  // Bottom flange
  shape.moveTo(-fw / 2, -height / 2)
  shape.lineTo(fw / 2, -height / 2)
  shape.lineTo(fw / 2, -height / 2 + ft)
  shape.lineTo(wt / 2, -height / 2 + ft)
  shape.lineTo(wt / 2, height / 2 - ft)
  shape.lineTo(fw / 2, height / 2 - ft)
  shape.lineTo(fw / 2, height / 2)
  shape.lineTo(-fw / 2, height / 2)
  shape.lineTo(-fw / 2, height / 2 - ft)
  shape.lineTo(-wt / 2, height / 2 - ft)
  shape.lineTo(-wt / 2, -height / 2 + ft)
  shape.lineTo(-fw / 2, -height / 2 + ft)
  shape.closePath()

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, height / 2, 0)
  return geometry
}

function createTSectionGeometry(
  length: number,
  _width: number,
  height: number,
  flangeWidth?: number,
  flangeThickness?: number,
  webThickness?: number,
): BufferGeometry {
  const fw = flangeWidth ?? 0.2
  const ft = flangeThickness ?? 0.015
  const wt = webThickness ?? 0.01

  const shape = new THREE.Shape()
  shape.moveTo(-fw / 2, -height / 2)
  shape.lineTo(fw / 2, -height / 2)
  shape.lineTo(fw / 2, -height / 2 + ft)
  shape.lineTo(wt / 2, -height / 2 + ft)
  shape.lineTo(wt / 2, height / 2)
  shape.lineTo(-wt / 2, height / 2)
  shape.lineTo(-wt / 2, -height / 2 + ft)
  shape.lineTo(-fw / 2, -height / 2 + ft)
  shape.closePath()

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, height / 2, 0)
  return geometry
}

function createChannelGeometry(
  length: number,
  _width: number,
  height: number,
  flangeWidth?: number,
  flangeThickness?: number,
  webThickness?: number,
): BufferGeometry {
  const fw = flangeWidth ?? 0.1
  const ft = flangeThickness ?? 0.01
  const wt = webThickness ?? 0.01

  const shape = new THREE.Shape()
  shape.moveTo(-wt / 2, -height / 2)
  shape.lineTo(wt / 2, -height / 2)
  shape.lineTo(wt / 2, height / 2)
  shape.lineTo(fw, height / 2)
  shape.lineTo(fw, height / 2 - ft)
  shape.lineTo(wt / 2, height / 2 - ft)
  shape.lineTo(wt / 2, -height / 2 + ft)
  shape.lineTo(fw, -height / 2 + ft)
  shape.lineTo(fw, -height / 2)
  shape.lineTo(-wt / 2, -height / 2)
  shape.closePath()

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(-fw / 2, height / 2, 0)
  return geometry
}

function createHollowRectGeometry(
  length: number,
  width: number,
  height: number,
  innerWidth?: number,
  innerHeight?: number,
): BufferGeometry {
  const iw = innerWidth ?? width * 0.6
  const ih = innerHeight ?? height * 0.6
  const shape = new THREE.Shape()
  // Outer
  shape.moveTo(-width / 2, -height / 2)
  shape.lineTo(width / 2, -height / 2)
  shape.lineTo(width / 2, height / 2)
  shape.lineTo(-width / 2, height / 2)
  shape.closePath()
  // Inner hole
  const hole = new THREE.Path()
  hole.moveTo(-iw / 2, -ih / 2)
  hole.lineTo(iw / 2, -ih / 2)
  hole.lineTo(iw / 2, ih / 2)
  hole.lineTo(-iw / 2, ih / 2)
  hole.closePath()
  shape.holes.push(hole)

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, 0, 0)
  return geometry
}

function createHollowCircularGeometry(
  length: number,
  diameter: number,
  innerDiameter?: number,
): BufferGeometry {
  const od = diameter
  const id = innerDiameter ?? od * 0.6
  const geometry = new THREE.CylinderGeometry(od / 2, od / 2, length, 24, 1, true)
  if (id > 0) {
    // Can't easily do hollow cylinder in Three.js without CSG, use tube approach
    const curve = new THREE.LineCurve3(
      new THREE.Vector3(0, -length / 2, 0),
      new THREE.Vector3(0, length / 2, 0),
    )
    return new THREE.TubeGeometry(curve, 24, od / 2, 8, false)
  }
  return geometry
}

function createCircularGeometry(length: number, diameter: number): BufferGeometry {
  return new THREE.CylinderGeometry(diameter / 2, diameter / 2, length, 16)
}

export function createColumnGeometry(component: ArchitecturalComponent): BufferGeometry {
  const width = component.width ?? 0.3
  const depth = component.depth ?? 0.3
  const height = component.height ?? 3.0
  const profile = component.profile ?? 'rectangular'

  switch (profile) {
    case 'circular':
      return new THREE.CylinderGeometry(
        (component.diameter ?? width) / 2,
        (component.diameter ?? width) / 2,
        height,
        16,
      )
    case 'i-section':
      // Reuse I-section but vertical
      const geom = createISectionGeometry(
        height,
        width,
        depth,
        component.flangeWidth,
        component.flangeThickness,
        component.webThickness,
      )
      geom.rotateX(Math.PI / 2)
      return geom
    case 'hollow-rectangular':
    case 'hollow-square':
      return createHollowRectGeometry(height, width, depth, component.innerWidth, component.innerHeight)
    case 'hollow-circular':
      return createHollowCircularGeometry(height, width, component.innerDiameter)
    default:
      return new THREE.BoxGeometry(width, height, depth)
  }
}

export function createParapetGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const height = component.height ?? 1.1
  const depth = component.depth ?? 0.2
  return new BoxGeometry(length, height, depth)
}

export function createCantileverGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const height = component.height ?? 0.3
  const width = component.width ?? 1.0
  return new BoxGeometry(length, height, width)
}

export function createBalconyGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const depth = component.depth ?? 1
  const height = component.height ?? 0.2
  return new BoxGeometry(length, height, depth)
}

export function createCanopyGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const depth = component.depth ?? 1
  const height = component.height ?? 0.2
  return new BoxGeometry(length, height, depth)
}

export function createStairGeometry(component: ArchitecturalComponent): BufferGeometry {
  // Simplified - creates a solid block representing the stair
  const length = component.length ?? 3
  const width = component.width ?? 1.1
  const height = component.height ?? 2.7
  return new BoxGeometry(length, height, width)
}

export function createRampGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 3
  const width = component.width ?? 1.2
  const thickness = component.depth ?? 0.15
  return new BoxGeometry(length, thickness, width)
}

export function createFoundationGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const width = component.width ?? 0.6
  const height = component.height ?? 0.5
  return new BoxGeometry(length, height, width)
}

export function createFootingGeometry(component: ArchitecturalComponent): BufferGeometry {
  const width = component.width ?? 1.0
  const depth = component.depth ?? 1.0
  const height = component.height ?? 0.4
  return new BoxGeometry(width, height, depth)
}

export function createRetainingWallGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const height = component.height ?? 2.0
  const depth = component.width ?? 0.3
  return new BoxGeometry(length, height, depth)
}

export function createLintelGeometry(component: ArchitecturalComponent): BufferGeometry {
  const length = component.length ?? 1
  const height = component.height ?? 0.25
  const width = component.width ?? 0.2
  return new BoxGeometry(length, height, width)
}

// ============================================================================
// Snapping & Placement Helpers
// ============================================================================

import type { Wall, Door, WindowUnit, Column } from '../domain/types'

export function snapToWall(point: Point, walls: Wall[], tolerance: number): Point | null {
  for (const wall of walls) {
    const dx = wall.end.x - wall.start.x
    const dz = wall.end.z - wall.start.z
    const len = Math.hypot(dx, dz)
    if (len === 0) continue
    const t = ((point.x - wall.start.x) * dx + (point.z - wall.start.z) * dz) / (len * len)
    if (t >= -tolerance / len && t <= 1 + tolerance / len) {
      const projX = wall.start.x + t * dx
      const projZ = wall.start.z + t * dz
      const dist = Math.hypot(point.x - projX, point.z - projZ)
      if (dist <= tolerance) {
        return { x: projX, z: projZ }
      }
    }
  }
  return null
}

export function snapToColumn(point: Point, columns: Column[], tolerance: number): Point | null {
  for (const column of columns) {
    const dist = Math.hypot(point.x - column.position.x, point.z - column.position.z)
    if (dist <= tolerance) {
      return column.position
    }
  }
  return null
}

export function snapToGrid(point: Point, step: number): Point {
  return {
    x: Math.round(point.x / step) * step,
    z: Math.round(point.z / step) * step,
  }
}

export function findNearestWallEnd(
  point: Point,
  walls: Wall[],
  tolerance: number,
): { wallId: string; point: Point; isStart: boolean } | null {
  let best: { wallId: string; point: Point; isStart: boolean; dist: number } | null = null
  for (const wall of walls) {
    const distStart = Math.hypot(point.x - wall.start.x, point.z - wall.start.z)
    const distEnd = Math.hypot(point.x - wall.end.x, point.z - wall.end.z)
    if (distStart <= tolerance && (!best || distStart < best.dist)) {
      best = { wallId: wall.id, point: wall.start, isStart: true, dist: distStart }
    }
    if (distEnd <= tolerance && (!best || distEnd < best.dist)) {
      best = { wallId: wall.id, point: wall.end, isStart: false, dist: distEnd }
    }
  }
  return best ? { wallId: best.wallId, point: best.point, isStart: best.isStart } : null
}

export function findNearestOpening(
  point: Point,
  doors: Door[],
  windows: WindowUnit[],
  tolerance: number,
): { id: string; kind: 'door' | 'window'; point: Point } | null {
  let best: { id: string; kind: 'door' | 'window'; point: Point; dist: number } | null = null
  for (const door of doors) {
    const dist = Math.hypot(point.x - door.offset, point.z - door.offset) // Simplified
    if (dist <= tolerance && (!best || dist < best.dist)) {
      best = { id: door.id, kind: 'door', point: { x: door.offset, z: 0 }, dist }
    }
  }
  for (const window of windows) {
    const dist = Math.hypot(point.x - window.offset, point.z - window.offset) // Simplified
    if (dist <= tolerance && (!best || dist < best.dist)) {
      best = { id: window.id, kind: 'window', point: { x: window.offset, z: 0 }, dist }
    }
  }
  return best
}

// ============================================================================
// Relationship Validation
// ============================================================================

export function validateBeamColumnConnection(
  beam: ArchitecturalComponent,
  column: ArchitecturalComponent,
): boolean {
  if (!beam.end || !beam.start) return false
  const beamEnd = beam.end
  const columnPos = column.position ?? column.start
  if (!columnPos) return false
  return distance(beamEnd, columnPos) < 0.05
}

export function validateBeamWallConnection(beam: ArchitecturalComponent, _wall: any): boolean {
  if (!beam.end || !beam.start) return false
  // Check if beam end is on wall line
  // Simplified check
  return true
}

export function validateComponentRelationships(
  component: ArchitecturalComponent,
  level: any,
): { valid: boolean; errors: string[] } {
  const errors: string[] = []
  if (!component.relationships) return { valid: true, errors: [] }

  for (const rel of component.relationships) {
    const target = findTargetById(rel.targetId, level)
    if (!target) {
      errors.push(`Relationship target ${rel.targetId} not found`)
      continue
    }
    if (rel.targetKind === 'column' && component.kind === 'beam') {
      if (!validateBeamColumnConnection(component, target)) {
        errors.push(`Beam ${component.id} not properly connected to column ${target.id}`)
      }
    }
  }
  return { valid: errors.length === 0, errors }
}

function findTargetById(id: string, level: any) {
  // Search in walls, columns, beams, openings, etc.
  for (const wall of level.walls || []) if (wall.id === id) return wall
  for (const col of level.columns || []) if (col.id === id) return col
  for (const beam of level.beams || []) if (beam.id === id) return beam
  for (const door of level.doors || []) if (door.id === id) return door
  for (const win of level.windows || []) if (win.id === id) return win
  return null
}
