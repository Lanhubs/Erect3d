import type { ArchitecturalFeature } from '../contracts/architectural-feature'
import type { Project } from '../contracts/project'
import type { ModelEntity } from './architectural-model-entities'

function compatible(feature: ArchitecturalFeature, entity: ModelEntity) {
  switch (feature.category) {
    case 'room':
      return entity.kind === 'room'
    case 'wall':
      return entity.kind === 'wall'
    case 'opening': {
      if (entity.kind !== 'opening') return false
      const subtype = feature.subtype.toLocaleLowerCase()
      if (/\b(window|glazing)\b/.test(subtype)) return entity.category === 'window'
      if (/\b(door|entry)\b/.test(subtype)) return entity.category === 'door'
      return true
    }
    case 'stair':
      return entity.kind === 'stair'
    case 'column':
      return entity.kind === 'column'
    case 'deck':
    case 'patio':
    case 'balcony':
    case 'veranda':
      return (
        (entity.kind === 'room' &&
          /\b(deck|patio|balcony|veranda|terrace)\b/i.test(`${entity.name} ${entity.category}`)) ||
        entity.profile === 'balcony' ||
        entity.profile === 'veranda'
      )
    case 'overhead-cover':
      return (
        entity.kind === 'roof' ||
        (entity.kind === 'architectural-system' &&
          ['canopy', 'pergola', 'veranda'].includes(entity.profile || ''))
      )
    case 'railing':
      return entity.profile === 'railing'
    case 'void':
    case 'stair-opening':
      return entity.kind === 'void'
    case 'landing':
      return entity.kind === 'stair'
    case 'boundary':
      return entity.kind === 'architectural-boundary'
    case 'circulation':
      return entity.kind === 'opening'
    case 'fixture':
      return entity.kind === 'fixture'
    default:
      return false
  }
}

export function labelsMatch(feature: ArchitecturalFeature, entity: ModelEntity) {
  if (feature.category !== 'room') return true
  const expected = feature.subtype.trim().toLocaleLowerCase(),
    generic = ['room', 'space', 'area', 'unknown']
  return (
    generic.includes(expected) ||
    [entity.name, entity.category].some((label) => label?.trim().toLocaleLowerCase() === expected)
  )
}

export function featureEntities(feature: ArchitecturalFeature, project: Project, entities: ModelEntity[]) {
  const candidates = new Set(feature.representedCandidateIds),
    systems = new Set(feature.representedSystemIds),
    ids = new Set(
      Object.entries(project.interpretation || {})
        .filter(([, record]) => record.candidateId && candidates.has(record.candidateId))
        .map(([entityId]) => entityId),
    )
  return entities.filter(
    (entity) =>
      (ids.has(entity.id) ||
        systems.has(entity.id) ||
        Boolean(entity.sourceCandidateId && candidates.has(entity.sourceCandidateId)) ||
        (feature.category === 'overhead-cover' && entity.kind === 'roof')) &&
      compatible(feature, entity),
  )
}
