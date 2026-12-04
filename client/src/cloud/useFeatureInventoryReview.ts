import { useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type {
  FeatureInventoryEntry,
  FeatureReview,
} from '../../../api/src/contracts/feature-inventory'
import type { Project } from '../domain/types'
import { renderedFeatureIds, renderedFeatureInventory } from './renderedFeatureInventory'
import type { Analysis } from './proposalReviewModel'
import { validateArchitecturalCompleteness } from '../../../api/src/workers/architectural-completeness'
import { featureDecisionKey } from '../../../api/src/contracts/feature-inventory'
import { useProject } from '../state/project'

export function restoreFeatureDecisions(
  inventory: FeatureInventoryEntry[],
  decisions: NonNullable<Project['featureDecisions']>,
) {
  const saved = new Map(decisions.map((decision) => [decision.key, decision]))
  return inventory.map((entry) => {
    const persisted = saved.get(featureDecisionKey(entry))
    const decision = entry.reviewDecision || persisted?.decision
    if (!decision) return entry
    return {
      ...entry,
      reviewDecision: decision,
      ...(entry.reviewNote || persisted?.note
        ? { reviewNote: entry.reviewNote || persisted?.note }
        : {}),
      ...(decision === 'reject'
        ? { status: 'unsupported' as const }
        : decision === 'confirm' || decision === 'modify'
          ? { status: 'reviewed' as const }
          : {}),
    }
  })
}

export function useFeatureInventoryReview(
  setAnalysis: Dispatch<SetStateAction<Analysis | undefined>>,
  levelId: string,
  dimensions: { width: number; height: number },
) {
  const [featureReviews, setFeatureReviews] = useState<Map<string, FeatureReview>>(new Map())

  return {
    featureReviews,
    syncAnalysis: (analysis: Analysis) => {
      const saved = analysis.result?.featureInventory || []
      const inventory = restoreFeatureDecisions(saved, useProject.getState().project?.featureDecisions || [])
      setFeatureReviews((previous) => {
        const activeIds = new Set(inventory.map((entry) => entry.id))
        const next = new Map([...previous].filter(([id]) => activeIds.has(id)))
        inventory.forEach((entry) => {
          if (entry.reviewDecision && !next.has(entry.id))
            next.set(entry.id, {
              featureId: entry.id,
              decision: entry.reviewDecision,
              ...(entry.reviewNote ? { note: entry.reviewNote } : {}),
            })
        })
        return next
      })
      setAnalysis((current) =>
        current?.result
          ? { ...current, result: { ...current.result, featureInventory: inventory } }
          : current,
      )
    },
    restore: (reviews?: FeatureReview[]) =>
      setFeatureReviews(new Map(reviews?.map((item) => [item.featureId, item]) || [])),
    record: (featureId: string, decision: FeatureReview['decision'], note?: string) =>
      setFeatureReviews((previous) =>
        new Map(previous).set(featureId, {
          featureId,
          decision,
          ...(note?.trim() ? { note: note.trim() } : {}),
        }),
      ),
    serialize: () => [...featureReviews.values()],
    onRendered: (renderedModel: Project) => {
      const ids = renderedFeatureIds(renderedModel)
      setAnalysis((current) => {
        if (!current?.result) return current
        const sourceFeatures = current.result.sourceFeatureInventory,
          completenessIssues = sourceFeatures
            ? validateArchitecturalCompleteness({
                sourceFeatures,
                interpretedFeatures: current.result.proposal.architecturalFeatures || [],
                project: renderedModel,
                levelId,
                dimensions,
              })
            : [
                {
                  code: 'MODEL_COMPLETENESS_INVENTORY_UNAVAILABLE',
                  severity: 'warning' as const,
                  message: 'The result has no pre-generation architectural inventory, so completeness cannot be verified.',
                },
              ],
          previousQuality = current.result.quality,
          retainedIssues =
            previousQuality?.issues.filter((issue) => !issue.code.startsWith('MODEL_COMPLETENESS_')) || [],
          issues = [...retainedIssues, ...completenessIssues],
          status =
            previousQuality?.status === 'blocked'
              ? 'blocked'
              : issues.length
                ? 'needs-review'
                : 'ready'
        return {
          ...current,
          result: {
            ...current.result,
            ...(current.result.featureInventory
              ? { featureInventory: renderedFeatureInventory(current.result.featureInventory, ids) }
              : {}),
            quality: { status, issues },
          },
        }
      })
    },
  }
}
