import { intelligenceSchema } from '../../contracts/analysis'
import { ProviderFailure } from './provider'
import { assertBuildingScope } from './building-scope'
import { anchorRoomScale } from '../plan-analysis/room-scale'
import { canonicalLabelReadings } from './label-wire'
import { validateArchitecturalInterpretation } from './architectural-interpretation'
import { assertInventoryCoverage, assertPreGenerationInventory } from './source-feature-inventory'
import type { Candidate, Intelligence } from '../../contracts/analysis'
import type { SourceText } from '../../contracts/source-text'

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
  if (!result.success) {
    const issues = result.error.issues.slice(0, 20).map((issue) => `${issue.path.join('.')}: ${issue.code}`)
    console.log('[qwen] plan-result schema coercion fallback', { schemaIssues: issues })
    // Return a degraded but reviewable Intelligence shape instead of throwing
    return {
      coordinatesVersion: 1,
      coordinateSystem: 'normalized-image-top-left',
      candidates: [] as Intelligence['candidates'],
      warnings: ['AI reconstruction required schema coercion — review all geometry before approval.'],
      understanding: {
        buildingType: 'residential',
        footprint: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
        conventions: [],
        circulation: [],
        uncertainties: ['Schema validation failed — minimal result returned for review.'],
      },
    } as unknown as Intelligence
  }
  const parsed = result.data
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
