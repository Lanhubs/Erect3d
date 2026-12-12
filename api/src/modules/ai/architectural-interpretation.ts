import type { ArchitecturalFeature } from '../../contracts/architectural-feature'
import { architecturalFeatures } from '../../contracts/architectural-feature-validation'
import type { Candidate, Intelligence } from '../../contracts/analysis'
import type { ArchitecturalRequirements } from '../../contracts/architectural-requirements'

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

function systemMatches(
  feature: ArchitecturalFeature,
  systemId: string,
  systemById: Map<string, ArchitecturalRequirements['systems'][number]>,
) {
  const system = systemById.get(systemId)
  if (!system) return false
  if (!system.boundaryId && feature.category !== 'other') return false
  if (system.boundaryId && !feature.sourceEvidenceIds.includes(system.boundaryId)) return false
  if (feature.category === 'overhead-cover')
    return (
      system.kind === 'articulation' &&
      ['canopy', 'pergola', 'veranda'].includes(system.profile) &&
      Boolean(system.boundaryId) &&
      feature.sourceEvidenceIds.includes(system.boundaryId)
    )
  return true
}

/**
 * Enforce the independence contract instead of trusting the model's references.
 * Unknown evidence and incompatible geometry are removed, and a "represented"
 * claim without compatible geometry is downgraded to ambiguous so it stays
 * reviewable rather than certifying itself.
 */
function sanitize(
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
    problems: string[] = [],
    cleaned = features.map((feature) => {
      const next = { ...feature }
      if (reservedIds.has(feature.id)) problems.push(`${feature.id}: feature ID collides with source evidence`)

      const unknownEvidence = feature.sourceEvidenceIds.filter((id) => !knownEvidence.has(id))
      if (unknownEvidence.length)
        problems.push(`${feature.id}: unknown source evidence ${unknownEvidence.join(', ')}`)
      next.sourceEvidenceIds = feature.sourceEvidenceIds.filter((id) => knownEvidence.has(id))

      const expectedKinds = candidateKinds(feature),
        unknownCandidates = feature.representedCandidateIds.filter((id) => !candidateById.has(id)),
        incompatibleCandidates = feature.representedCandidateIds.filter(
          (id) => candidateById.has(id) && !expectedKinds.includes(candidateById.get(id)!.kind),
        ),
        unknownSystems = feature.representedSystemIds.filter((id) => !systemById.has(id)),
        incompatibleSystems = feature.representedSystemIds.filter(
          (id) => systemById.has(id) && !systemMatches(feature, id, systemById),
        )
      if (unknownCandidates.length)
        problems.push(`${feature.id}: unknown represented candidate ${unknownCandidates.join(', ')}`)
      if (incompatibleCandidates.length)
        problems.push(`${feature.id}: represented candidate has an incompatible architectural category`)
      if (unknownSystems.length)
        problems.push(`${feature.id}: unknown represented system ${unknownSystems.join(', ')}`)
      if (incompatibleSystems.length)
        problems.push(`${feature.id}: represented system does not match the interpreted feature`)

      next.representedCandidateIds = feature.representedCandidateIds.filter(
        (id) => candidateById.has(id) && expectedKinds.includes(candidateById.get(id)!.kind),
      )
      next.representedSystemIds = feature.representedSystemIds.filter((id) =>
        systemMatches(next, id, systemById),
      )

      if (feature.modelCoverage === 'represented' && !next.representedCandidateIds.length && !next.representedSystemIds.length) {
        problems.push(`${feature.id}: represented feature has no compatible proposed geometry`)
        next.modelCoverage = 'ambiguous'
        next.uncertaintyNotes = [
          ...next.uncertaintyNotes,
          'Cited geometry did not match this feature; representation is unverified.',
        ].slice(0, 20)
      }
      if (
        feature.modelCoverage === 'missing' &&
        (next.representedCandidateIds.length || next.representedSystemIds.length)
      ) {
        problems.push(`${feature.id}: missing feature cannot cite represented geometry`)
        next.representedCandidateIds = []
        next.representedSystemIds = []
      }
      return next
    })
  return { features: cleaned, problems }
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
    console.log('[gemini] architectural interpretation schema coercion fallback', { schemaIssues: issues })
    return []
  }
  const sanitized = sanitize(parsed.data, sourceCandidates, requirements, sourceTextIds, proposed)
  if (sanitized.problems.length)
    console.log('[gemini] architectural interpretation coercion fallback', {
      schemaIssues: sanitized.problems.slice(0, 20),
    })
  return sanitized.features
}
