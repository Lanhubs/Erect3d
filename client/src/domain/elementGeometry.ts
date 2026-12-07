import { systemSelection } from './systemEditing'
import type { Building, Level, Point, Selection, ArchitecturalComponent, ComponentKind } from './types'
import { atWall } from '../geometry/math'
import { stairOpening } from '../geometry/stairs'

const componentKinds: ComponentKind[] = [
  'beam',
  'column',
  'lintel',
  'parapet',
  'cantilever',
  'balcony',
  'canopy',
  'straight-stair',
  'l-stair',
  'u-stair',
  'spiral-stair',
  'ramp',
  'foundation',
  'footing',
  'retaining-wall',
]

function isArchitecturalComponent(element: any): element is ArchitecturalComponent {
  return (
    element &&
    typeof element === 'object' &&
    'kind' in element &&
    componentKinds.includes(element.kind as ComponentKind)
  )
}

export function selectedElement(building: Building, selection: Selection) {
  if (!selection) return null
  if (selection.kind === 'architecture') return systemSelection(building, selection.id)
  if (selection.kind === 'fence')
    return building.siteFence?.id === selection.id
      ? {
          level: building.levels[0],
          element: building.siteFence,
          points: building.siteFence.boundary || [],
          height: building.siteFence.height,
        }
      : null
  for (const level of building.levels) {
    const collections = {
      wall: level.walls,
      door: level.doors,
      window: level.windows,
      passage: level.passages,
      room: level.rooms,
      slab: level.slabs,
      column: level.columns,
      stair: level.stairs,
      ramp: level.ramps,
      seating: level.seatingSections,
      detail: level.details,
      furniture: level.furniture,
      component: level.components,
    }
    const element = collections[selection.kind]?.find((item) => item.id === selection.id)
    if (!element) continue
    let points: Point[] = [],
      height = 0.08
    if ('wallId' in element) {
      const wall = level.walls.find((item) => item.id === element.wallId)
      if (!wall) return null
      points = [atWall(wall, element.offset), atWall(wall, element.offset + element.width)]
      height = 'sill' in element ? element.sill : 0.1
    } else if ('polygon' in element) {
      points = element.polygon
      height = 'elevation' in element ? element.elevation : 0.04
    } else if ('position' in element) {
      const position = element.position
      if (position) points = [position]
      height = element.height / 2
    } else if (selection.kind === 'stair') {
      points = stairOpening(element as NonNullable<Level['stairs']>[number], building.levels)
      height = 0.1
    } else if ('start' in element && 'end' in element) {
      const start = element.start
      const end = element.end
      if (start && end) points = [start, end]
      height =
        'height' in element ? element.height / 2 : 'startElevation' in element ? element.startElevation : 0.1
      if ('baseElevation' in element) height += element.baseElevation
    } else if (selection.kind === 'component' && isArchitecturalComponent(element)) {
      // Handle architectural components with position or start/end
      if (element.position) {
        points = [element.position]
        height = (element.height ?? element.width ?? 1) / 2
      } else if (element.start && element.end) {
        points = [element.start, element.end]
        height = (element.height ?? 1) / 2
      } else {
        points = [{ x: 0, z: 0 }]
        height = 0.5
      }
    }
    return { level, element, points, height }
  }
  return null
}
export const pointsCenter = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / Math.max(1, points.length),
  z: points.reduce((sum, p) => sum + p.z, 0) / Math.max(1, points.length),
})
export type ElementChange = {
  move?: Point
  vertex?: { index: number; point: Point }
  rotate?: number
  scale?: number
  height?: number
}
export const canRotate = (selection: Selection) =>
  !!selection && !['door', 'window', 'passage'].includes(selection.kind)
export const canAdjustHeight = (selection: Selection) => !!selection && !['stair'].includes(selection.kind)
