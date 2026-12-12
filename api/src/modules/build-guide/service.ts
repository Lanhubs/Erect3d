import type { Database } from '../../db/connection'
import type { Config } from '../../config/env'
import { loadDocument } from '../projects/documents'
import { planModel } from '../../config/ai'
import type { Project } from '../../contracts/project'
import { buildEstimate } from '../../../../client/src/buildGuide/estimate'
import { sanitizeBuildPlan } from '../../../../client/src/domain/buildPlan'
import { parseGuideNarrative, type GuideNarrative, type GuidePayload } from './prompt'
import type { GuideProvider } from './provider'
import { saveConstructionGuide } from './store'

export type GuideJobPayload = { model?: string; notes?: string }

/** Server-authoritative deterministic 8-stage construction guide computed from the stored document. */
export function buildAuthoritativeGuide(document: Project, planOverride?: unknown) {
  const plan = sanitizeBuildPlan(planOverride ?? document.buildPlan)
  const building = document.buildings[0]
  return { buildingId: building.id, plan, estimate: buildEstimate({ building, plan }) }
}

/** The server recomputes the estimate from its own copy of the document — the client never supplies numbers. */
export function guidePayload(document: Project, notes?: string): GuidePayload {
  const { plan, estimate } = buildAuthoritativeGuide(document)
  return {
    country: estimate.card.country,
    currency: estimate.card.currency,
    tier: plan.tier,
    delivery: plan.delivery,
    ground: plan.ground,
    access: plan.access,
    mains: plan.mains,
    season: plan.season,
    floorArea: estimate.summary.floorArea,
    storeys: estimate.summary.storeys,
    phases: estimate.programme.phases.map((phase) => {
      const budget = estimate.budget.find((entry) => entry.id === phase.id)
      return {
        id: phase.id,
        label: phase.label,
        cost: budget?.subtotal ?? { low: 0, high: 0 },
        weeks: phase.weeks,
      }
    }),
    materials: estimate.materials.map((entry) => ({
      label: entry.label,
      quantity: entry.quantity,
      unit: entry.unit,
    })),
    userNotes: notes,
  }
}

export async function runGuideNarrative(
  db: Database,
  config: Config,
  provider: GuideProvider | undefined,
  projectId: string,
  payload: GuideJobPayload,
  signal: AbortSignal,
  meta?: { actorId?: string; jobId?: string },
): Promise<GuideNarrative> {
  if (!provider) throw Object.assign(new Error('Build guide AI is not configured'), { status: 503 })
  const snapshot = await loadDocument(db, projectId)
  const document = snapshot.document as Project
  const estimatePayload = guidePayload(document, payload.notes)
  const model = payload.model || planModel(config)
  const reply = await provider.narrate(model, estimatePayload, signal)
  const narrative = parseGuideNarrative(reply.text)
  if (meta?.actorId) {
    const auth = buildAuthoritativeGuide(document)
    await saveConstructionGuide(db, {
      projectId,
      actorId: meta.actorId,
      buildingId: auth.buildingId,
      modelRevision: snapshot.revision,
      plan: auth.plan,
      estimate: auth.estimate,
      narrative,
      jobId: meta.jobId ?? null,
    }).catch(() => {})
  }
  return narrative
}
