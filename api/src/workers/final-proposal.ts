import type { Candidate, AnalysisJob, Intelligence } from '../contracts/analysis'
import { enhanceProposal } from '../modules/ai/enhancement'
import { reconcile } from '../modules/ai/reconcile'
import { classifiedMeasurements } from './source-measurements'
import { alignOpeningHosts } from './opening-hosts'
import { sourceEnvelope } from './source-envelope'
import { implyMissingDoors } from './imply-doors'
import { implyRoomFurniture } from './imply-furniture'

export async function buildFinalProposal({
  input,
  proposals,
  backend,
  rebuilding,
  asset,
  measurements,
  metresPerPixel,
  auditBaseline,
  bytes,
}: {
  input: AnalysisJob
  proposals: Intelligence[]
  backend: boolean
  rebuilding: boolean
  asset: { metadata: { width: number; height: number } }
  measurements?: { candidates?: Candidate[] }
  metresPerPixel: number
  auditBaseline?: Intelligence
  bytes: Uint8Array
}) {
  const reconciled = reconcile(
    backend
      ? [
          ...(auditBaseline?.candidates || []),
          ...classifiedMeasurements(measurements?.candidates || [], proposals, asset.metadata),
        ]
      : input.options.purpose === 'enhance'
        ? []
        : input.deterministicCandidates,
    proposals,
    input.options.mode,
    {
      width: asset.metadata.width,
      height: asset.metadata.height,
      metresPerPixel,
    },
    rebuilding ? [] : input.context?.candidates,
  )
  let proposal = rebuilding
    ? {
        ...reconciled,
        candidates: reconciled.candidates.map(
          ({ targetId: _targetId, action: _action, confirmedFields: _confirmedFields, ...item }) => item,
        ),
      }
    : enhanceProposal(reconciled, input.context?.candidates || [])
  if (backend && rebuilding) {
    proposal = alignOpeningHosts(
      await sourceEnvelope(proposal, bytes),
      asset.metadata.width,
      asset.metadata.height,
    )
    proposal = implyMissingDoors(proposal, asset.metadata.width, asset.metadata.height, metresPerPixel)
    if (['full', 'furniture', 'fixtures'].includes(input.options.mode)) {
      proposal = implyRoomFurniture(proposal, asset.metadata.width, asset.metadata.height, metresPerPixel)
    }
  }
  return proposal
}
