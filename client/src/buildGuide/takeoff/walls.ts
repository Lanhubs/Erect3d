import type { Door, Level, Wall, WindowUnit } from '../../domain/types'
import { wallLength } from '../../geometry/math'

export type OpeningRow = { label: string; width: number; height: number; wallId: string }
export type WallRow = {
  id: string
  levelName: string
  start: { x: number; z: number }
  end: { x: number; z: number }
  length: number
  thickness: number
  height: number
  side: 'exterior' | 'interior'
  openings: OpeningRow[]
  netArea: number
}
export type Box = { minX: number; maxX: number; minZ: number; maxZ: number; width: number; depth: number }

const onEdge = (value: number, min: number, max: number) =>
  Math.abs(value - min) < 1e-6 || Math.abs(value - max) < 1e-6

/**
 * A wall is exterior when the model says so, or when both endpoints sit on the
 * level's bounding box — the boundary of the building. Thickness alone cannot
 * tell a 200 mm partition from a 200 mm perimeter wall.
 */
export function sideOf(wall: Wall, box: Box | null): 'exterior' | 'interior' {
  if (wall.kind === 'interior' || wall.kind === 'partition') return 'interior'
  if (wall.kind === 'exterior') return 'exterior'
  const onBox =
    box &&
    onEdge(wall.start.x, box.minX, box.maxX) &&
    onEdge(wall.start.z, box.minZ, box.maxZ) &&
    onEdge(wall.end.x, box.minX, box.maxX) &&
    onEdge(wall.end.z, box.minZ, box.maxZ)
  return onBox ? 'exterior' : 'interior'
}

export function boxOf(walls: Wall[]): Box | null {
  const points = walls.flatMap((wall) => [wall.start, wall.end])
  if (!points.length) return null
  const xs = points.map((point) => point.x),
    zs = points.map((point) => point.z)
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minZ = Math.min(...zs),
    maxZ = Math.max(...zs)
  return { minX, maxX, minZ, maxZ, width: maxX - minX, depth: maxZ - minZ }
}

export function wallRows(level: Level, levelName: string, box: Box | null): WallRow[] {
  const doors = new Map<string, Door[]>(),
    windows = new Map<string, WindowUnit[]>()
  for (const door of level.doors) doors.set(door.wallId, [...(doors.get(door.wallId) ?? []), door])
  for (const window of level.windows)
    windows.set(window.wallId, [...(windows.get(window.wallId) ?? []), window])
  return level.walls.map((wall) => {
    const openings = [
      ...(doors.get(wall.id) ?? []).map((door) => ({
        label: 'Door',
        width: door.width,
        height: door.height,
        wallId: door.wallId,
      })),
      ...(windows.get(wall.id) ?? []).map((window) => ({
        label: 'Window',
        width: window.width,
        height: window.height,
        wallId: window.wallId,
      })),
    ]
    const openingArea = openings.reduce((sum, opening) => sum + opening.width * opening.height, 0)
    const length = wallLength(wall)
    return {
      id: wall.id,
      levelName,
      start: { ...wall.start },
      end: { ...wall.end },
      length,
      thickness: wall.thickness,
      height: wall.height,
      side: sideOf(wall, box),
      openings,
      netArea: Math.max(0, length * wall.height - openingArea),
    }
  })
}
