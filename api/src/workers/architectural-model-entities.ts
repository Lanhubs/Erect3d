import type { Project } from '../contracts/project'
import type { FeatureInventoryEntry } from '../contracts/feature-inventory'

export type SourcePoint = { x: number; y: number }
export type ModelEntity = {
  id: string
  kind: FeatureInventoryEntry['category'] | 'roof'
  sourceCandidateId?: string
  relatedFeatureIds?: string[]
  points?: SourcePoint[]
  worldPoints?: { x: number; z: number }[]
  name?: string
  category?: string
  wallId?: string
  thickness?: number
  fromLevelId?: string
  toLevelId?: string
  profile?: string
}

function sourcePoint(
  point: { x: number; z: number },
  project: Project,
  levelId: string,
  dimensions: { width: number; height: number },
): SourcePoint | undefined {
  const level = project.buildings.flatMap((building) => building.levels).find((item) => item.id === levelId),
    calibration = level?.calibration
  if (!calibration || !dimensions.width || !dimensions.height) return undefined
  const alignment = level.alignment || { x: 0, z: 0 }
  return {
    x: ((point.x - alignment.x) / calibration.metresPerPixel + calibration.a.x) / dimensions.width,
    y: ((point.z - alignment.z) / calibration.metresPerPixel + calibration.a.z) / dimensions.height,
  }
}

function entity(
  base: ModelEntity,
  project: Project,
  levelId: string,
  dimensions: { width: number; height: number },
): ModelEntity {
  return {
    ...base,
    ...(base.worldPoints
      ? {
          points: base.worldPoints.flatMap((point) => {
            const mapped = sourcePoint(point, project, levelId, dimensions)
            return mapped ? [mapped] : []
          }),
        }
      : {}),
  }
}

function openingPoint(
  wallId: string,
  offset: number,
  width: number,
  level: Project['buildings'][number]['levels'][number],
) {
  const wall = level.walls.find((item) => item.id === wallId)
  if (!wall) return undefined
  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z)
  if (!length) return undefined
  const ratio = (offset + width / 2) / length
  return {
    x: wall.start.x + (wall.end.x - wall.start.x) * ratio,
    z: wall.start.z + (wall.end.z - wall.start.z) * ratio,
  }
}

export function architecturalModelEntities(
  project: Project,
  levelId: string,
  dimensions: { width: number; height: number },
): ModelEntity[] {
  const building = project.buildings.find((item) => item.levels.some((level) => level.id === levelId)),
    level = building?.levels.find((item) => item.id === levelId)
  if (!building || !level) return []
  const records = project.interpretation || {},
    result: ModelEntity[] = [],
    add = (value: ModelEntity) => result.push(entity(value, project, levelId, dimensions))
  for (const wall of level.walls)
    add({
      id: wall.id,
      kind: 'wall',
      sourceCandidateId: records[wall.id]?.candidateId,
      worldPoints: [wall.start, wall.end],
      thickness: wall.thickness,
    })
  for (const room of level.rooms)
    add({
      id: room.id,
      kind: 'room',
      sourceCandidateId: records[room.id]?.candidateId,
      worldPoints: room.polygon,
      name: room.name,
      category: room.category,
    })
  for (const opening of [
    ...level.doors.map((item) => ({ ...item, kind: 'door' })),
    ...level.windows.map((item) => ({ ...item, kind: 'window' })),
    ...(level.passages || []).map((item) => ({ ...item, kind: 'passage' })),
  ]) {
    const point = openingPoint(opening.wallId, opening.offset, opening.width, level)
    add({
      id: opening.id,
      kind: 'opening',
      sourceCandidateId: records[opening.id]?.candidateId,
      ...(point ? { worldPoints: [point] } : {}),
      wallId: opening.wallId,
      category: opening.kind,
    })
  }
  for (const column of level.columns || [])
    add({
      id: column.id,
      kind: 'column',
      sourceCandidateId: records[column.id]?.candidateId,
      worldPoints: [column.position],
    })
  for (const stair of level.stairs || [])
    add({
      id: stair.id,
      kind: 'stair',
      sourceCandidateId: records[stair.id]?.candidateId,
      worldPoints: [stair.start],
      fromLevelId: stair.fromLevelId,
      toLevelId: stair.toLevelId,
    })
  for (const item of level.furniture || [])
    add({
      id: item.id,
      kind: 'fixture',
      sourceCandidateId: records[item.id]?.candidateId,
      worldPoints: [item.position],
    })
  for (const system of building.systems?.systems || []) {
    if (system.levelId !== levelId) continue
    const base = {
      id: system.id,
      sourceCandidateId: system.sourceCandidateId,
      relatedFeatureIds: system.relatedFeatureIds,
    }
    if (system.kind === 'spiral-stair') add({ ...base, kind: 'stair', worldPoints: [system.center] })
    else if (system.kind === 'articulation') {
      const kind =
        system.profile === 'canopy' || system.profile === 'pergola' || system.profile === 'veranda'
          ? 'architectural-system'
          : system.profile === 'balcony'
            ? 'architectural-boundary'
            : system.profile === 'railing'
              ? 'architectural-system'
              : 'architectural-system'
      add({
        ...base,
        kind,
        profile: system.profile,
        worldPoints: system.footprint || system.path,
      })
    } else if (system.kind === 'void') add({ ...base, kind: 'void', worldPoints: system.polygon })
    else if (system.kind === 'massing')
      add({ ...base, kind: 'architectural-boundary', worldPoints: system.polygon })
    else if (system.kind === 'core' || system.kind === 'shaft')
      add({ ...base, kind: 'void', worldPoints: system.polygon })
    else if (system.kind === 'curtain-wall')
      add({ ...base, kind: 'architectural-system', worldPoints: system.path })
    else if (system.kind === 'beam')
      add({ ...base, kind: 'architectural-system', worldPoints: [system.start, system.end] })
  }
  for (const section of building.roofSections || [])
    if (section.levelId === levelId) add({ id: section.id, kind: 'roof', worldPoints: section.footprint })
  return result
}
