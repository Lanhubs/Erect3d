import { useMemo } from 'react'
import { BoxGeometry } from 'three'
import type { ArchitecturalComponent } from '../domain/types'
import {
  createBeamGeometry,
  createColumnGeometry,
  createParapetGeometry,
  createCantileverGeometry,
  createBalconyGeometry,
  createCanopyGeometry,
  createStairGeometry,
  createRampGeometry,
  createFoundationGeometry,
  createFootingGeometry,
  createRetainingWallGeometry,
  createLintelGeometry,
} from '../geometry/archComponents'

function getMaterialProps(material: string, color?: string, selected = false) {
  const isMetal = ['steel', 'steel-galvanized', 'aluminium'].includes(material)
  const isGlass = material === 'glass'
  const baseColor = selected ? '#c5a16c' : color || '#788584'
  return {
    color: isGlass ? '#a6c5e5' : baseColor,
    metalness: isMetal ? 0.6 : 0.1,
    roughness: isGlass ? 0.1 : isMetal ? 0.3 : 0.6,
    transparent: isGlass,
    opacity: isGlass ? 0.7 : 1,
    side: isGlass ? 2 : undefined,
  }
}

function getComponentColor(component: ArchitecturalComponent, selected: boolean) {
  if (selected) return '#c5a16c'
  return component.color || '#788584'
}

function toVector3(arr: number[]): [number, number, number] {
  return [arr[0], arr[1], arr[2] || 0]
}

function toEuler(arr: number[]): [number, number, number] {
  return [arr[0], arr[1], arr[2] || 0]
}

export function ComponentMesh({
  component,
  selection,
  select,
}: {
  component: ArchitecturalComponent
  selection: any
  select: (s: any) => void
}) {
  const isSelected = selection?.kind === 'component' && selection.id === component.id
  const color = getComponentColor(component, isSelected)
  const materialProps = useMemo(
    () => getMaterialProps(component.material, color, isSelected),
    [component.material, color, isSelected],
  )

  const geometry = useMemo(() => {
    switch (component.kind) {
      case 'beam':
        return createBeamGeometry(component)
      case 'column':
        return createColumnGeometry(component)
      case 'parapet':
        return createParapetGeometry(component)
      case 'cantilever':
        return createCantileverGeometry(component)
      case 'balcony':
        return createBalconyGeometry(component)
      case 'canopy':
        return createCanopyGeometry(component)
      case 'straight-stair':
      case 'l-stair':
      case 'u-stair':
      case 'spiral-stair':
        return createStairGeometry(component)
      case 'ramp':
        return createRampGeometry(component)
      case 'foundation':
        return createFoundationGeometry(component)
      case 'footing':
        return createFootingGeometry(component)
      case 'retaining-wall':
        return createRetainingWallGeometry(component)
      case 'lintel':
        return createLintelGeometry(component)
      default:
        const length = component.length ?? component.width ?? 1
        const height = component.height ?? 1
        const width = component.width ?? 1
        return new BoxGeometry(length, height, width)
    }
  }, [component])

  const position = useMemo(() => {
    if (component.position) {
      return [component.position.x, component.elevation, component.position.z] as [number, number, number]
    }
    if (component.start && component.end) {
      return [
        (component.start.x + component.end.x) / 2,
        component.elevation,
        (component.start.z + component.end.z) / 2,
      ] as [number, number, number]
    }
    return [component.start?.x ?? 0, component.elevation, component.start?.z ?? 0] as [number, number, number]
  }, [component.start, component.end, component.position, component.elevation])

  const rotation = useMemo(() => {
    if (component.rotation !== undefined) return [0, component.rotation, 0] as [number, number, number]
    if (component.start && component.end) {
      const dx = component.end.x - component.start.x
      const dz = component.end.z - component.start.z
      return [0, -Math.atan2(dz, dx), 0] as [number, number, number]
    }
    return [0, component.rotation ?? 0, 0] as [number, number, number]
  }, [component.start, component.end, component.rotation])

  const handleClick = (event: React.MouseEvent) => {
    event.stopPropagation()
    select({ kind: 'component', id: component.id })
  }

  if (component.visible === false) return null
  return (
    <mesh
      geometry={geometry}
      position={toVector3(position)}
      rotation={toEuler(rotation)}
      castShadow
      receiveShadow
      onClick={handleClick}
      onPointerOver={() => {}}
    >
      <meshStandardMaterial
        color={materialProps.color}
        metalness={materialProps.metalness}
        roughness={materialProps.roughness}
        transparent={materialProps.transparent}
        opacity={materialProps.opacity}
        side={materialProps.side as 0 | 1 | 2 | undefined}
      />
    </mesh>
  )
}
