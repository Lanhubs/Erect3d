import type { Candidate, AnalysisInput } from '../../contracts/analysis'
import type { Project } from '../../contracts/project'
import { digest } from '../../security/tokens'
import { ApiError } from '../../security/errors'
import { convertProposal } from '../../../../client/src/intelligence/convertProposal'
import { ProposalError } from '../../../../client/src/intelligence/errors'
export { imageToWorld } from '../../../../client/src/intelligence/convertProposal'

export type ConversionIssue = { id: string; kind: Candidate['kind']; reason: string }

export function convertCandidatesDetailed(
  project: Project,
  input: AnalysisInput,
  analysisId: string,
  candidates: Candidate[],
  dimensions: { width: number; height: number },
) {
  try {
    const { document, warnings, skipped } = convertProposal(
      project,
      input,
      analysisId,
      candidates,
      dimensions,
      (id, suffix) => `ai_${digest(`${analysisId}:${id}:${suffix}`).slice(0, 32)}`,
    )
    return { document, warnings, skipped: skipped as ConversionIssue[] }
  } catch (error) {
    if (error instanceof ProposalError) throw new ApiError(error.status, error.code, error.message)
    throw error
  }
}

export function convertCandidates(
  project: Project,
  input: AnalysisInput,
  analysisId: string,
  candidates: Candidate[],
  dimensions: { width: number; height: number },
) {
  return convertCandidatesDetailed(project, input, analysisId, candidates, dimensions).document
}
