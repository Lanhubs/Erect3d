import type { Intelligence } from '../contracts/analysis'
import type { ArchitecturalFeature } from '../contracts/architectural-feature'
import type { FeatureInventoryEntry } from '../contracts/feature-inventory'
import type { Project } from '../contracts/project'
import { spatiallyRelated } from './feature-spatial'
import { buildSourceInventory } from './feature-inventory-source'
export { featureInventoryIssues } from './feature-inventory-issues'

type InventoryInput = {
  measured: Parameters<typeof buildSourceInventory>[0]['measured']
  proposal: Intelligence
  sourceId: string
  levelId: string
  buildingId?: string
  buildingName?: string
  levelName?: string
  dimensions: { width: number; height: number }
  metresPerPixel?: number
  generatedProject?: Project
  modelValidated: boolean
}

function architecturalCategory(feature: ArchitecturalFeature): FeatureInventoryEntry['category'] {
  switch (feature.category) {
    case 'opening':
      return 'opening'
    case 'room':
      return 'room'
    case 'stair':
    case 'landing':
      return 'stair'
    case 'column':
      return 'column'
    case 'fixture':
      return 'fixture'
    case 'void':
    case 'stair-opening':
      return 'void'
    case 'wall':
      return 'wall'
    case 'deck':
    case 'patio':
    case 'balcony':
    case 'veranda':
    case 'boundary':
      return 'architectural-boundary'
    case 'overhead-cover':
    case 'railing':
      return 'architectural-system'
    default:
      return 'unclassified'
  }
}

export function buildFeatureInventory(input: InventoryInput): FeatureInventoryEntry[] {
  const { entries, generated, candidates } = buildSourceInventory(input),
    { proposal, sourceId, levelId, buildingId, buildingName, levelName, modelValidated } = input

  for (const feature of proposal.architecturalFeatures || []) {
    const generatedEntityIds = [
        ...new Set([
          ...feature.representedCandidateIds.flatMap((id) => generated.entities.get(id) || []),
          ...feature.representedSystemIds.filter((id) => generated.systems.has(id)),
        ]),
      ],
      status: FeatureInventoryEntry['status'] =
        feature.modelCoverage !== 'represented'
          ? 'needs-review'
          : generatedEntityIds.length
            ? 'generated'
            : modelValidated
              ? 'validated'
              : 'classified'
    entries.push({
      id: feature.id,
      sourceId,
      ...(buildingId ? { buildingId } : {}),
      ...(buildingName ? { buildingName } : {}),
      ...(levelName ? { levelName } : feature.levelLabel ? { levelName: feature.levelLabel } : {}),
      category: architecturalCategory(feature),
      subtype: feature.subtype,
      sourcePoints: feature.sourceCoordinates,
      sourceBounds: feature.sourceBounds,
      ...(feature.estimatedDimensions.widthMetres ||
      feature.estimatedDimensions.depthMetres ||
      feature.estimatedDimensions.heightMetres
        ? {
            estimatedDimensions: {
              ...(feature.estimatedDimensions.widthMetres
                ? { width: feature.estimatedDimensions.widthMetres }
                : {}),
              ...(feature.estimatedDimensions.depthMetres
                ? { depth: feature.estimatedDimensions.depthMetres }
                : {}),
              ...(feature.estimatedDimensions.heightMetres
                ? { height: feature.estimatedDimensions.heightMetres }
                : {}),
            },
          }
        : {}),
      ...(feature.orientationDegrees === null ? {} : { orientation: feature.orientationDegrees }),
      levelId,
      relatedFeatureIds: [
        ...new Set([
          ...feature.sourceEvidenceIds,
          ...feature.relationships.map((relation) => relation.featureId),
          ...(feature.associatedSpaceFeatureId ? [feature.associatedSpaceFeatureId] : []),
        ]),
      ],
      confidence: feature.confidence,
      confidenceBand:
        feature.interpretationStatus === 'confirmed'
          ? 'high'
          : feature.interpretationStatus === 'inferred'
            ? 'medium'
            : 'low',
      evidence: feature.evidence,
      uncertaintyNotes: feature.uncertaintyNotes,
      status,
      modelCoverage: feature.modelCoverage,
      ...(feature.representedCandidateIds[0]
        ? { candidateId: feature.representedCandidateIds[0] }
        : {}),
      generatedEntityIds,
    })
  }
  appendAuditEntries(entries, proposal, candidates, sourceId, levelId, buildingId, buildingName, levelName)
  return entries
}

function appendAuditEntries(
  entries: FeatureInventoryEntry[],
  proposal: Intelligence,
  candidates: Map<string, Parameters<typeof buildSourceInventory>[0]['measured'][number]>,
  sourceId: string,
  levelId: string,
  buildingId?: string,
  buildingName?: string,
  levelName?: string,
) {
  for (const [index, finding] of (proposal.sourceAuditFindings || []).entries()) {
    if (
      proposal.architecturalFeatures?.some(
        (feature) =>
          feature.sourceBounds.x === finding.sourceBounds.x &&
          feature.sourceBounds.y === finding.sourceBounds.y &&
          feature.sourceBounds.width === finding.sourceBounds.width &&
          feature.sourceBounds.height === finding.sourceBounds.height &&
          feature.modelCoverage === finding.status,
      )
    )
      continue
    const compatible = entries.filter((entry) => {
      const related =
          finding.relatedFeatureIds.some((id) => entry.candidateId === id || entry.id === id),
        spatial =
          finding.category === 'overhead-cover'
            ? entry.category === 'architectural-system' &&
              ['canopy', 'pergola', 'veranda'].includes(entry.subtype || '')
            : finding.category === 'stair'
              ? entry.category === 'stair'
              : finding.category === 'outdoor-space'
                ? ['source-label', 'architectural-boundary', 'room'].includes(entry.category)
                : ['stair', 'opening', 'architectural-boundary'].includes(entry.category)
      return spatial && (related || spatiallyRelated(finding.sourceBounds, entry.sourceBounds))
    })
    const represented = finding.status === 'missing' && compatible.some((entry) => entry.status === 'generated')
    entries.push({
      id: `audit_${index}`,
      sourceId,
      ...(buildingId ? { buildingId } : {}),
      ...(buildingName ? { buildingName } : {}),
      ...(levelName ? { levelName } : {}),
      category: 'source-audit',
      subtype: finding.category,
      sourceBounds: finding.sourceBounds,
      levelId,
      relatedFeatureIds: [
        ...new Set([
          ...finding.relatedFeatureIds.filter((id) => candidates.has(id)),
          ...compatible.flatMap((entry) => (entry.candidateId ? [entry.candidateId] : [])),
        ]),
      ],
      confidence: 1,
      evidence: finding.evidence,
      uncertaintyNotes: [`Independent source audit classified this feature as ${finding.status}.`],
      status: represented ? 'generated' : 'needs-review',
      generatedEntityIds: represented
        ? [...new Set(compatible.flatMap((entry) => entry.generatedEntityIds))]
        : [],
    })
  }
}
