import type { FeatureInventoryEntry } from '../../../api/src/contracts/feature-inventory'
import type { Project } from '../domain/types'

export function renderedFeatureIds(project: Project) {
  const renderedIds = new Set<string>()
  for (const [entityId, record] of Object.entries(project.interpretation || {})) {
    renderedIds.add(entityId)
    if (record.candidateId) renderedIds.add(record.candidateId)
  }
  for (const building of project.buildings)
    for (const system of building.systems?.systems || []) {
      renderedIds.add(system.id)
      if (system.sourceCandidateId) renderedIds.add(system.sourceCandidateId)
    }

  return renderedIds
}

export function renderedFeatureInventory(
  entries: FeatureInventoryEntry[],
  renderedIds: Set<string>,
) {
  return entries.map((entry) => {
    const hasGeneratedGeometry = entry.generatedEntityIds.length
      ? entry.generatedEntityIds.every((id) => renderedIds.has(id))
      : Boolean(entry.candidateId && renderedIds.has(entry.candidateId))
    return hasGeneratedGeometry &&
      !['detected', 'needs-review', 'unsupported'].includes(entry.status)
      ? { ...entry, status: 'rendered' as const }
      : entry
  })
}
