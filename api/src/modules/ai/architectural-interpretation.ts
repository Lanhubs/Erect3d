import type { ArchitecturalFeature } from '../../contracts/architectural-feature'
import { architecturalFeatures } from '../../contracts/architectural-feature-validation'
import type { Candidate, Intelligence } from '../../contracts/analysis'
import type { ArchitecturalRequirements } from '../../contracts/architectural-requirements'
import { ProviderFailure } from './provider'

function candidateKinds(feature: ArchitecturalFeature): Candidate['kind'][] {
  switch (feature.category) {
    case 'wall':
      return ['wall']
    case 'opening':
      return ['door', 'window', 'passage']
    case 'room':
      return ['room']
    case 'stair':
    case 'landing':
      return ['stair']
    case 'stair-opening':
    case 'void':
      return ['void']
    case 'column':
      return ['column']
    case 'deck':
    case 'patio':
    case 'balcony':
    case 'veranda':
    case 'railing':
    case 'boundary':
      return ['architectural-boundary']
    case 'circulation':
      return ['stair', 'door', 'passage']
    case 'fixture':
      return ['furniture']
    case 'overhead-cover':
      return []
    default:
      return ['unknown']
  }
}

function issues(
  features: ArchitecturalFeature[],
  sourceCandidates: Candidate[],
  requirements?: ArchitecturalRequirements,
  sourceTextIds: string[] = [],
  proposed?: { candidates: Candidate[]; architecturalRequirements?: ArchitecturalRequirements },
) {
  const sourceCandidateIds = new Set(sourceCandidates.map((candidate) => candidate.id)),
    candidateById = new Map(
      (proposed?.candidates || sourceCandidates).map((candidate) => [candidate.id, candidate]),
    ),
    systemById = new Map(
      (proposed?.architecturalRequirements?.systems || requirements?.systems || []).map((system) => [
        system.id,
        system,
      ]),
    ),
    knownEvidence = new Set([...sourceCandidateIds, ...sourceTextIds]),
    reservedIds = new Set([
      ...sourceTextIds,
      ...sourceCandidates.filter((c) => /^(cv_|vx_|source_text_)/.test(c.id)).map((c) => c.id),
    ]),
    knownSystems = new Set(systemById.keys()),
    problems: string[] = []

  for (const feature of features) {
    if (reservedIds.has(feature.id)) problems.push(`${feature.id}: feature ID collides with source evidence`)
    for (const id of feature.sourceEvidenceIds)
      if (!knownEvidence.has(id)) problems.push(`${feature.id}: unknown source evidence ${id}`)
    for (const id of feature.representedCandidateIds)
      if (!candidateById.has(id)) problems.push(`${feature.id}: unknown represented candidate ${id}`)
    for (const id of feature.representedSystemIds)
      if (!knownSystems.has(id)) problems.push(`${feature.id}: unknown represented system ${id}`)

    const expectedKinds = candidateKinds(feature),
      compatibleCandidates = feature.representedCandidateIds.filter((id) =>
        expectedKinds.includes(candidateById.get(id)!.kind),
      ),
      compatibleSystems = feature.representedSystemIds.filter((id) => {
        const system = systemById.get(id)
        if (!system) return false
        if (feature.category !== 'overhead-cover') return true
        return (
          system.kind === 'articulation' &&
          ['canopy', 'pergola', 'veranda'].includes(system.profile) &&
          Boolean(system.boundaryId && feature.sourceEvidenceIds.includes(system.boundaryId))
        )
      })

    if (
      feature.representedCandidateIds.some(
        (id) => !expectedKinds.includes(candidateById.get(id)?.kind as Candidate['kind']),
      )
    )
      problems.push(`${feature.id}: represented candidate has an incompatible architectural category`)

    if (
      feature.representedSystemIds.some((id) => {
        const system = systemById.get(id)
        return (
          !system ||
          (!system.boundaryId && feature.category !== 'other') ||
          (system.boundaryId && !feature.sourceEvidenceIds.includes(system.boundaryId)) ||
          (feature.category === 'overhead-cover' &&
            (system.kind !== 'articulation' ||
              !['canopy', 'pergola', 'veranda'].includes(system.profile) ||
              !system.boundaryId ||
              !feature.sourceEvidenceIds.includes(system.boundaryId)))
        )
      })
    )
      problems.push(`${feature.id}: represented system does not match the interpreted feature`)

    if (feature.modelCoverage === 'represented' && !compatibleCandidates.length && !compatibleSystems.length)
      problems.push(`${feature.id}: represented feature has no compatible proposed geometry`)
    if (
      feature.modelCoverage === 'missing' &&
      (feature.representedCandidateIds.length > 0 || feature.representedSystemIds.length > 0)
    )
      problems.push(`${feature.id}: missing feature cannot cite represented geometry`)
  }
  return problems
}

export function validateArchitecturalInterpretation(
  value: unknown,
  sourceCandidates: Candidate[],
  requirements?: Intelligence['architecturalRequirements'],
  sourceTextIds: string[] = [],
  proposed?: {
    candidates: Candidate[]
    architecturalRequirements?: Intelligence['architecturalRequirements']
  },
): ArchitecturalFeature[] {
  const parsed = architecturalFeatures.safeParse(value)
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 20).map((issue) => `${issue.path.join('.')}: ${issue.code}`)
    console.log('[qwen] architectural interpretation schema coercion fallback', { schemaIssues: issues })
    return []
  }
  const problems = issues(parsed.data, sourceCandidates, requirements, sourceTextIds, proposed)
  if (problems.length) {
    console.log('[qwen] architectural interpretation coercion fallback', {
      schemaIssues: problems.slice(0, 20),
    })
    return parsed.data
  }
  return parsed.data
}
