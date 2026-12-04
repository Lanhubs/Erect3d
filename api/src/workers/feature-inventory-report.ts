import type { Candidate, Intelligence, AnalysisInput } from '../contracts/analysis'
import type { Project } from '../contracts/project'
import type { ModelQuality } from '../modules/plan-analysis/quality'
import { buildableCandidates } from '../modules/plan-analysis/quality'
import { buildReconstruction } from '../modules/plan-analysis/reconstruction'
import type { Job } from '../jobs/queue'
import { featureInventoryIssues } from './feature-inventory-issues'
import { buildFeatureInventory } from './feature-inventory'
import { validateArchitecturalCompleteness } from './architectural-completeness'
import type { ArchitecturalFeature } from '../contracts/architectural-feature'

type ReportInput = {
  input: AnalysisInput
  job: Pick<Job, 'id'>
  current?: { document: Project }
  proposal: Intelligence
  sourceFeatures?: ArchitecturalFeature[]
  measurements?: {
    candidates?: Candidate[]
    report?: { candidateEvidenceOmitted?: number }
  }
  asset: { metadata: { width: number; height: number } }
  metresPerPixel?: number
  quality: ModelQuality
}

export function buildFeatureInventoryReport({
  input,
  job,
  current,
  proposal,
  sourceFeatures,
  measurements,
  asset,
  metresPerPixel,
  quality,
}: ReportInput) {
  const backend = input.options.engine === 'backend',
    rebuilding = input.options.purpose === 'rebuild',
    building = current?.document.buildings.find((item) =>
      item.levels.some((level) => level.id === input.levelId),
    ),
    level = building?.levels.find((item) => item.id === input.levelId),
    dimensions = { width: asset.metadata.width, height: asset.metadata.height },
    generatedProject =
      backend && rebuilding && current && quality.status !== 'blocked'
        ? buildReconstruction(
            current.document,
            input,
            job.id,
            proposal,
            buildableCandidates(proposal.candidates),
            dimensions,
            true,
          )
        : undefined,
    inventory = buildFeatureInventory({
      measured: measurements?.candidates || [],
      proposal,
      sourceId: input.sourceId,
      levelId: input.levelId,
      buildingId: building?.id,
      buildingName: building?.name,
      levelName: level?.name,
      dimensions,
      metresPerPixel,
      generatedProject,
      modelValidated: Boolean(generatedProject),
    }),
    completenessIssues = sourceFeatures
      ? generatedProject
        ? validateArchitecturalCompleteness({
            sourceFeatures,
            interpretedFeatures: proposal.architecturalFeatures || [],
            project: generatedProject,
            levelId: input.levelId,
            dimensions,
          })
        : backend && rebuilding
          ? [
              {
                code: 'MODEL_COMPLETENESS_MODEL_UNAVAILABLE',
                severity: 'warning' as const,
                message:
                  'A generated model was unavailable, so architectural completeness could not be verified.',
              },
            ]
          : []
      : [
          {
            code: 'MODEL_COMPLETENESS_INVENTORY_UNAVAILABLE',
            severity: 'warning' as const,
            message:
              'The result has no pre-generation architectural inventory, so completeness cannot be verified.',
          },
        ],
    issues = [...featureInventoryIssues(inventory), ...completenessIssues]
  if (
    proposal.warnings.some((warning) => warning.includes('independent source-feature audit was unavailable'))
  )
    issues.push({
      code: 'SOURCE_FEATURE_AUDIT_UNAVAILABLE',
      severity: 'warning',
      message:
        'The independent source-feature audit did not complete. Review stairs, outdoor spaces and coverings manually.',
    })
  const omittedMeasurements = measurements?.report?.candidateEvidenceOmitted || 0
  if (omittedMeasurements)
    issues.push({
      code: 'SOURCE_FEATURE_EVIDENCE_TRUNCATED',
      severity: 'warning',
      message: `${omittedMeasurements} native measurement candidates exceeded the analysis budget. The source-image inventory is retained, but verify those locations before applying the model.`,
    })
  const remainingIssues = Math.max(0, 100 - quality.issues.length)
  if (remainingIssues && issues.length) {
    quality.issues.push(...issues.slice(0, remainingIssues))
    if (quality.status === 'ready') quality.status = 'needs-review'
  }
  return inventory
}
