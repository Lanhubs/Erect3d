import { candidateSchema, intelligenceSchema } from '../../contracts/analysis'
import { ProviderFailure } from './provider'
import { assertBuildingScope } from './building-scope'
import { anchorRoomScale } from '../plan-analysis/room-scale'
import { canonicalLabelReadings } from './label-wire'
import { validateArchitecturalInterpretation } from './architectural-interpretation'
import { assertInventoryCoverage, assertPreGenerationInventory } from './source-feature-inventory'
import type { Candidate, Intelligence } from '../../contracts/analysis'
import type { SourceText } from '../../contracts/source-text'

const optionalKeys = [
  'sourceText',
  'labelReadings',
  'architecturalRequirements',
  'architecturalFeatures',
  'sourceFeatureInventory',
  'sourceAuditFindings',
  'vision',
  'understanding',
  'dispositions',
  'designs',
] as const

function salvagePlan(value: unknown, issues: string[]): Intelligence {
  if (!value || typeof value !== 'object')
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, issues)
  const record = value as Record<string, unknown>
  if ('candidates' in record && !Array.isArray(record.candidates))
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, issues)
  if (
    !['candidates', 'understanding', 'architecturalFeatures', 'sourceFeatureInventory', 'labelReadings', 'architecturalRequirements', 'dispositions'].some(
      (key) => key in record,
    )
  )
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, issues)
  const rawCandidates = Array.isArray(record.candidates) ? record.candidates : [],
    byId = new Map<string, Candidate>()
  for (const raw of rawCandidates) {
    const parsed = candidateSchema.safeParse(raw)
    if (parsed.success) byId.set(parsed.data.id, parsed.data)
  }
  const candidates = [...byId.values()]
  if (rawCandidates.length > 0 && candidates.length === 0)
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, issues)
  if (candidates.length > 2000) throw new ProviderFailure('AI_TOO_MANY_CANDIDATES', false)

  const warnings = Array.isArray(record.warnings)
    ? record.warnings.filter((item): item is string => typeof item === 'string').slice(0, 99)
    : []
  warnings.push('Some AI output required schema correction; review the retained geometry before approval.')
  const salvaged: Record<string, unknown> = {
    coordinatesVersion: 1,
    coordinateSystem: 'normalized-image-top-left',
    candidates,
    warnings,
  }
  // Optional metadata is validated independently. A bad label, roof, or feature
  // inventory must never delete otherwise valid structural candidates.
  for (const key of optionalKeys) {
    if (record[key] === undefined) continue
    const schema = intelligenceSchema.shape[key]
    const parsed = schema.safeParse(record[key])
    if (parsed.success) salvaged[key] = parsed.data
  }
  const result = intelligenceSchema.safeParse(salvaged)
  if (!result.success)
    throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, issues)
  return result.data
}

export function validatedPlanResult(
  value: unknown,
  width: number,
  height: number,
  evidence?: {
    candidates: Candidate[]
    architecturalRequirements?: Intelligence['architecturalRequirements']
    sourceText?: SourceText
    proposedCandidates?: Candidate[]
    sourceFeatureInventory?: Intelligence['sourceFeatureInventory']
  },
) {
  const candidate =
    value && typeof value === 'object' && 'labelReadings' in value
      ? { ...value, labelReadings: canonicalLabelReadings(value.labelReadings) }
      : value
  const result = intelligenceSchema.safeParse(candidate)
  const parsed = result.success
    ? result.data
    : salvagePlan(
        candidate,
        result.error.issues.slice(0, 20).map((issue) => `${issue.path.join('.')}: ${issue.code}`),
      )
  if (parsed.sourceFeatureInventory) {
    parsed.sourceFeatureInventory = validateArchitecturalInterpretation(
      parsed.sourceFeatureInventory,
      evidence?.candidates || [],
      evidence?.architecturalRequirements || parsed.architecturalRequirements,
      evidence?.sourceText?.items.map((item) => item.id),
      {
        candidates: evidence?.proposedCandidates || evidence?.candidates || [],
        architecturalRequirements: evidence?.architecturalRequirements || parsed.architecturalRequirements,
      },
    )
    assertPreGenerationInventory(parsed.sourceFeatureInventory)
  }
  if (parsed.architecturalFeatures) {
    parsed.architecturalFeatures = validateArchitecturalInterpretation(
      parsed.architecturalFeatures,
      evidence?.candidates || [],
      evidence?.architecturalRequirements || parsed.architecturalRequirements,
      evidence?.sourceText?.items.map((item) => item.id),
      {
        candidates: evidence?.proposedCandidates || evidence?.candidates || [],
        architecturalRequirements: evidence?.architecturalRequirements || parsed.architecturalRequirements,
      },
    )
    if (evidence?.sourceFeatureInventory)
      assertInventoryCoverage(evidence.sourceFeatureInventory, parsed.architecturalFeatures)
    if (!parsed.sourceAuditFindings)
      parsed.sourceAuditFindings = parsed.architecturalFeatures.flatMap((feature) => {
        const category =
          feature.category === 'stair'
            ? 'stair'
            : feature.category === 'overhead-cover'
              ? 'overhead-cover'
              : ['deck', 'patio', 'balcony', 'veranda'].includes(feature.category)
                ? 'outdoor-space'
                : feature.category === 'circulation'
                  ? 'circulation'
                  : undefined
        if (!category || feature.modelCoverage === 'represented') return []
        return [
          {
            category,
            status: feature.modelCoverage === 'missing' ? 'missing' : 'ambiguous',
            sourceBounds: feature.sourceBounds,
            relatedFeatureIds: feature.sourceEvidenceIds,
            evidence: feature.evidence,
          },
        ]
      })
  }
  assertBuildingScope(parsed)
  return anchorRoomScale(parsed, width, height)
}
