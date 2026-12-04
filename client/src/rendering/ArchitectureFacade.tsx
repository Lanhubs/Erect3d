import { useMemo } from 'react'
import type { Level, Selection, WindowUnit, Wall } from '../domain/types'
import { wallSolids, wallRects } from '../geometry/walls'
import { windowAssembly } from '../geometry/windowAssembly'
import { EntityInstances, spatialBatches } from './EntityInstances'
type Part = {
  center: [number, number, number]
  size: [number, number, number]
  rotation: number
  selection?: NonNullable<Selection>
}
export function batchedFacadeIds(level: Level, generatedIds: ReadonlySet<string>, selection: Selection) {
  return new Set(
    level.walls
      .filter(
        (wall) =>
          generatedIds.has(wall.id) &&
          !wall.curve &&
          selection?.id !== wall.id &&
          !level.doors.some((door) => door.wallId === wall.id) &&
          !level.passages?.some((item) => item.wallId === wall.id) &&
          !level.windows.some((window) => window.wallId === wall.id && selection?.id === window.id),
      )
      .map((wall) => wall.id),
  )
}
type WallParts = { windows: WindowUnit[]; concrete: Part[]; glass: Part[]; frames: Part[]; sills: Part[] }
const wallCache = new WeakMap<Wall, WallParts>()
export function facadeWallParts(wall: Wall, windows: WindowUnit[]): WallParts {
  const previous = wallCache.get(wall)
  if (
    previous &&
    previous.windows.length === windows.length &&
    windows.every((window, index) => window === previous.windows[index])
  )
    return previous
  const concrete: Part[] = [],
    glass: Part[] = [],
    frames: Part[] = [],
    sills: Part[] = []
  for (const solid of wallSolids(wall, [], windows, []))
    for (const rect of wallRects(wall, solid)) {
      concrete.push({ ...rect, selection: { kind: 'wall', id: wall.id } })
      if (solid.bottom === 0)
        frames.push({
          center: [rect.center[0], 0.045, rect.center[2]],
          size: [rect.size[0], 0.09, wall.thickness + 0.018],
          rotation: rect.rotation,
          selection: { kind: 'wall', id: wall.id },
        })
    }
  for (const window of windows) {
    const assembly = windowAssembly(wall, window)
    glass.push(...assembly.glass)
    frames.push(...assembly.frame, ...assembly.hardware)
    sills.push(...assembly.sill)
  }
  const result = { windows, concrete, glass, frames, sills }
  wallCache.set(wall, result)
  return result
}
export function ArchitectureFacade({
  level,
  ids,
  color,
  select,
}: {
  level: Level
  ids: ReadonlySet<string>
  color: string
  select: (selection: Selection) => void
}) {
  const parts = useMemo(() => {
    const concrete = new Map<string, Part[]>(),
      glass: Part[] = [],
      frames: Part[] = [],
      sills: Part[] = []
    for (const wall of level.walls.filter((item) => ids.has(item.id))) {
      const windows = level.windows.filter((window) => window.wallId === wall.id)
      const rows = facadeWallParts(wall, windows),
        tone = wall.color || color,
        parts = concrete.get(tone) || []
      parts.push(...rows.concrete)
      concrete.set(tone, parts)
      glass.push(...rows.glass)
      frames.push(...rows.frames)
      sills.push(...rows.sills)
    }
    return { concrete, glass, frames, sills }
  }, [level, ids, color])
  return (
    <group name="instanced-editable-architectural-facade">
      {[...parts.concrete].flatMap(([tone, rows]) =>
        [...spatialBatches(rows)].map(([zone, batch]) => (
          <EntityInstances key={`${tone}:${zone}`} parts={batch} color={tone} select={select} />
        )),
      )}
      {[...spatialBatches(parts.sills)].map(([zone, batch]) => (
        <EntityInstances
          key={`sill:${zone}`}
          parts={batch}
          color="#c1beb4"
          material="stone"
          select={select}
        />
      ))}
      {[...spatialBatches(parts.frames)].map(([zone, batch]) => (
        <EntityInstances
          key={`frame:${zone}`}
          parts={batch}
          color="#526069"
          material="metal"
          select={select}
        />
      ))}
      {[...spatialBatches(parts.glass)].map(([zone, batch]) => (
        <EntityInstances
          key={`glass:${zone}`}
          parts={batch}
          color="#a4c7d2"
          material="glass"
          shadow={false}
          select={select}
        />
      ))}
    </group>
  )
}
