import type { Candidate, Intelligence } from '../contracts/analysis'
import { validateArchitecturalInterpretation } from '../modules/ai/architectural-interpretation'
import { assertInventoryCoverage } from '../modules/ai/source-feature-inventory'
import { buildFeatureInventoryReport } from './feature-inventory-report'

type AuditMeasurements = {
  candidates?: Candidate[]
  sourceText?: { items: { id: string }[] }
  report?: { candidateEvidenceOmitted?: number }
}

type InventoryInput = Parameters<typeof buildFeatureInventoryReport>[0]

export function sourceAuditContext(proposals: Intelligence[]) {
  return {
    labelReadings: proposals.flatMap((item) => item.labelReadings || []).slice(-300),
    architecturalRequirements: [...proposals]
      .reverse()
      .find((item) => item.architecturalRequirements)?.architecturalRequirements,
  }
}

export function clearsPassCandidates(pass: string) {
  return (
    pass === 'global-understanding' ||
    pass === 'source-feature-inventory' ||
    pass === 'consistency' ||
    pass === 'architecture-completion' ||
    pass === 'source-architectural-interpretation'
  )
}

export function buildFinalFeatureInventory({
  input,
  job,
  current,
  proposal,
  measurements,
  asset,
  metresPerPixel,
  quality,
  proposals,
  contextCandidates,
}: InventoryInput & {
  measurements?: AuditMeasurements
  proposals: Intelligence[]
  contextCandidates?: Candidate[]
}) {
  if (proposal.architecturalFeatures)
    proposal.architecturalFeatures = validateArchitecturalInterpretation(
      proposal.architecturalFeatures,
      [
        ...(measurements?.candidates || []),
        ...proposals.flatMap((item) => item.candidates),
      ],
      proposal.architecturalRequirements,
      measurements?.sourceText?.items.map((item) => item.id),
      {
        candidates: [...proposal.candidates, ...(contextCandidates || [])],
        architecturalRequirements: proposal.architecturalRequirements,
      },
    )
  const sourceInventory = proposals.find((item) => item.sourceFeatureInventory)?.sourceFeatureInventory
  if (sourceInventory && proposal.architecturalFeatures)
    assertInventoryCoverage(sourceInventory, proposal.architecturalFeatures)
  return buildFeatureInventoryReport({
    input,
    job,
    current,
    proposal,
    sourceFeatures: sourceInventory,
    measurements,
    asset,
    metresPerPixel,
    quality,
  })
}
