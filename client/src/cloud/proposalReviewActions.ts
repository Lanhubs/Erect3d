import type { Dispatch, SetStateAction } from 'react'
import type { Candidate } from '../../../api/src/contracts/analysis'
import type { FeatureReview } from '../../../api/src/contracts/feature-inventory'
import type { ReconstructionContext } from './reconstructionContext'
import { reconstructionUpdate } from './reconstructionState'
import type { CloudSession } from './useCloudProject'
import type { useSourceScope } from './useSourceScope'
import { applyProposal } from './proposalAcceptance'
import type { Acceptance, Analysis } from './proposalReviewModel'

export function createProposalReviewActions(input: {
  context: ReconstructionContext
  scope: ReturnType<typeof useSourceScope>
  session: CloudSession
  analysisId: string
  taskKey: string
  refresh: () => Promise<unknown>
  acceptance?: Acceptance
  setAcceptance: Dispatch<SetStateAction<Acceptance | undefined>>
  candidates: Candidate[]
  selected: Set<string>
  allowConfirmed: Set<string>
  featureReviews: Map<string, FeatureReview>
  selectedDesigns: Set<string>
  replaceLevel: boolean
  backend: boolean
  analysis?: Analysis
  setError: (message: string) => void
  setBusy: (busy: boolean) => void
}) {
  const run = async (action: () => Promise<unknown>) => {
    input.setBusy(true)
    input.setError('')
    try {
      input.scope.assertCurrent()
      await action()
      input.scope.assertCurrent()
      await input.refresh()
      return true
    } catch (error) {
      if (!input.scope.current()) return false
      const message = (error as Error).message
      input.setError(message)
      if (input.analysis?.status === 'ready')
        reconstructionUpdate(
          input.context,
          input.analysis,
          input.analysisId,
          `Could not apply the reconstruction: ${message}. Nothing from this result has been applied.`,
        )
      return false
    } finally {
      if (input.scope.current()) input.setBusy(false)
    }
  }
  const accept = () =>
    applyProposal({
      context: input.context,
      scope: input.scope,
      session: input.session,
      analysisId: input.analysisId,
      taskKey: input.taskKey,
      acceptance: input.acceptance,
      setAcceptance: input.setAcceptance,
      candidates: input.candidates,
      selected: input.selected,
      allowConfirmed: input.allowConfirmed,
      featureReviews: input.featureReviews,
      selectedDesigns: input.selectedDesigns,
      replaceLevel: input.replaceLevel,
      backend: input.backend,
    })
  return { run, accept }
}
