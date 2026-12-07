import type { Candidate, Intelligence } from '../contracts/analysis'
import type { FeatureInventoryEntry } from '../contracts/feature-inventory'
import type { Project } from '../contracts/project'

function category(candidate: Candidate): FeatureInventoryEntry['category'] {
  if (candidate.kind === 'door' || candidate.kind === 'window' || candidate.kind === 'passage')
    return 'opening'
  if (candidate.kind === 'furniture') return 'fixture'
  if (candidate.kind === 'unknown') return 'unclassified'
  return candidate.kind
}

function bounds(points: { x: number; y: number }[]) {
  if (!points.length) return undefined
  const xs = points.map((point) => point.x),
    ys = points.map((point) => point.y)
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  }
}

function generatedEntities(project?: Project) {
  const entities = new Map<string, string[]>(),
    systems = new Set<string>()
  for (const [entityId, record] of Object.entries(project?.interpretation || {})) {
    if (!record.candidateId) continue
    entities.set(record.candidateId, [...(entities.get(record.candidateId) || []), entityId])
  }
  for (const building of project?.buildings || [])
    for (const system of building.systems?.systems || []) {
      systems.add(system.id)
      if (system.sourceCandidateId)
        entities.set(system.sourceCandidateId, [...(entities.get(system.sourceCandidateId) || []), system.id])
    }
  return { entities, systems }
}

export function buildSourceInventory({
  measured,
  proposal,
  sourceId,
  buildingId,
  buildingName,
  levelName,
  levelId,
  dimensions,
  metresPerPixel,
  generatedProject,
  modelValidated,
}: {
  measured: Candidate[]
  proposal: Intelligence
  sourceId: string
  buildingId?: string
  buildingName?: string
  levelName?: string
  levelId: string
  dimensions: { width: number; height: number }
  metresPerPixel?: number
  generatedProject?: Project
  modelValidated: boolean
}) {
  const generated = generatedEntities(generatedProject),
    proposed = new Map(proposal.candidates.map((candidate) => [candidate.id, candidate])),
    decisions = new Map((proposal.dispositions || []).map((item) => [item.candidateId, item.decision])),
    candidates = new Map(measured.map((candidate) => [candidate.id, candidate]))
  for (const candidate of proposal.candidates) candidates.set(candidate.id, candidate)

  const entries: FeatureInventoryEntry[] = []
  for (const [id, sourceCandidate] of candidates) {
    const candidate = proposed.get(id) || sourceCandidate,
      sourceBounds = bounds(sourceCandidate.points),
      generatedEntityIds = generated.entities.get(id) || [],
      decision = decisions.get(id),
      status: FeatureInventoryEntry['status'] =
        decision === 'reject'
          ? 'unsupported'
          : candidate.kind === 'unknown'
            ? 'needs-review'
            : generatedEntityIds.length
              ? 'generated'
              : proposed.has(id)
                ? modelValidated
                  ? 'validated'
                  : 'classified'
                : 'detected'
    const size =
      metresPerPixel && sourceBounds
        ? {
            width: sourceBounds.width * dimensions.width * metresPerPixel,
            depth: sourceBounds.height * dimensions.height * metresPerPixel,
          }
        : undefined
    const first = sourceCandidate.points[0],
      last = sourceCandidate.points.at(-1),
      orientation =
        first && last && sourceCandidate.points.length === 2
          ? (Math.atan2((last.y - first.y) * dimensions.height, (last.x - first.x) * dimensions.width) *
              180) /
            Math.PI
          : undefined
    entries.push({
      id,
      sourceId,
      ...(buildingId ? { buildingId } : {}),
      ...(buildingName ? { buildingName } : {}),
      ...(levelName ? { levelName } : {}),
      category: category(candidate),
      subtype: candidate.roomCategory || candidate.furnitureType || candidate.label || candidate.kind,
      sourcePoints: sourceCandidate.points,
      sourceBounds,
      ...(size?.width && size.depth ? { estimatedDimensions: size } : {}),
      ...(orientation === undefined ? {} : { orientation }),
      levelId,
      relatedFeatureIds: candidate.wallId ? [candidate.wallId] : [],
      confidence: candidate.confidence,
      evidence: candidate.evidence,
      uncertaintyNotes: candidate.uncertainties,
      status,
      candidateId: id,
      generatedEntityIds,
    })
  }

  const readings = new Map((proposal.labelReadings || []).map((item) => [item.sourceId, item]))
  for (const label of proposal.sourceText?.items || []) {
    const reading = readings.get(label.id),
      linkedCandidates = reading?.candidateIds || [],
      generatedEntityIds = linkedCandidates.flatMap(
        (candidateId) => generated.entities.get(candidateId) || [],
      ),
      sourceBounds = label.bounds,
      status: FeatureInventoryEntry['status'] =
        reading && ['dimension', 'annotation', 'title', 'site'].includes(reading.role)
          ? 'unsupported'
          : generatedEntityIds.length
            ? 'generated'
            : linkedCandidates.length
              ? 'classified'
              : 'needs-review'
    entries.push({
      id: label.id,
      sourceId,
      ...(buildingId ? { buildingId } : {}),
      ...(buildingName ? { buildingName } : {}),
      ...(levelName ? { levelName } : {}),
      category: 'source-label',
      subtype: reading?.reading || label.text,
      sourceBounds,
      levelId,
      relatedFeatureIds: linkedCandidates,
      confidence: label.confidence,
      evidence: `Source text: ${label.text}`,
      uncertaintyNotes: reading
        ? [reading.reason]
        : ['No architectural interpretation is linked to this label.'],
      status,
      generatedEntityIds,
    })
  }

  for (const system of proposal.architecturalRequirements?.systems || []) {
    const boundary = system.boundaryId ? candidates.get(system.boundaryId) : undefined,
      generatedEntityIds = system.boundaryId ? generated.entities.get(system.boundaryId) || [] : [],
      points = boundary?.points,
      sourceBounds = points ? bounds(points) : undefined
    entries.push({
      id: system.id,
      sourceId,
      ...(buildingId ? { buildingId } : {}),
      ...(buildingName ? { buildingName } : {}),
      ...(levelName ? { levelName } : {}),
      category: 'architectural-system',
      subtype: system.kind === 'articulation' ? system.profile : system.kind,
      ...(points ? { sourcePoints: points } : {}),
      ...(sourceBounds ? { sourceBounds } : {}),
      levelId,
      relatedFeatureIds: Array.from(
        new Set([...(system.boundaryId ? [system.boundaryId] : []), ...(system.relatedFeatureIds || [])]),
      ),
      confidence: boundary?.confidence || 0,
      evidence: system.evidence,
      uncertaintyNotes: system.assumptions || [],
      status: generatedEntityIds.length ? 'generated' : modelValidated ? 'validated' : 'needs-review',
      ...(system.boundaryId ? { candidateId: system.boundaryId } : {}),
      generatedEntityIds,
    })
  }
  return { entries, generated, candidates }
}
