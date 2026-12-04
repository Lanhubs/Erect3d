import { Hono } from 'hono'
import { z } from 'zod'
import type { ApiEnv } from '../../middleware/types'
import type { Services } from '../../config/services'
import { body, param } from '../../contracts/http'
import { buildPlanSchema, type Project } from '../../contracts/project'
import { authorize } from '../../security/permissions'
import { ApiError } from '../../security/errors'
import { idempotent } from '../../security/idempotency'
import { enqueue } from '../../jobs/queue'
import { loadDocument } from '../projects/documents'
import { buildAuthoritativeGuide } from './service'
import { getConstructionGuide, listConstructionGuides, saveConstructionGuide } from './store'

const guideRequest = z
  .object({
    notes: z.string().max(1200).optional(),
  })
  .strict()

const saveGuideRequest = z
  .object({
    plan: buildPlanSchema.optional(),
  })
  .strict()

/**
 * Construction guide endpoints: persisted 8-stage snapshots plus the optional
 * background AI narrative job.
 */
export function buildGuideRoutes(services: Services) {
  const { db, config } = services,
    routes = new Hono<ApiEnv>()

  routes.get('/:projectId/build-guide/history', async (context) => {
    const projectId = param(context, 'projectId'),
      actor = context.get('actor')
    await authorize(db, actor, projectId, 'view')
    const guides = await listConstructionGuides(db, projectId)
    return context.json({ guides })
  })

  routes.get('/:projectId/build-guide/history/:guideId', async (context) => {
    const projectId = param(context, 'projectId'),
      guideId = param(context, 'guideId'),
      actor = context.get('actor')
    await authorize(db, actor, projectId, 'view')
    const guide = await getConstructionGuide(db, projectId, guideId)
    if (!guide) throw new ApiError(404, 'NOT_FOUND', 'Construction guide snapshot not found')
    return context.json({ guide })
  })

  routes.post('/:projectId/build-guide/save', async (context) => {
    const projectId = param(context, 'projectId'),
      actor = context.get('actor'),
      input = await body(context, saveGuideRequest)
    await authorize(db, actor, projectId, 'edit')
    const snapshot = await loadDocument(db, projectId)
    const auth = buildAuthoritativeGuide(snapshot.document as Project, input.plan)
    const guide = await saveConstructionGuide(db, {
      projectId,
      actorId: actor.id,
      buildingId: auth.buildingId,
      modelRevision: snapshot.revision,
      plan: auth.plan,
      estimate: auth.estimate,
    })
    return context.json({ guide }, 201)
  })

  routes.post('/:projectId/build-guide/narrative', async (context) => {
    if (!services.guideProvider)
      throw new ApiError(
        503,
        'BUILD_GUIDE_AI_UNAVAILABLE',
        'The AI-assisted guide has not been enabled on this server',
      )
    const projectId = param(context, 'projectId'),
      actor = context.get('actor'),
      input = await body(context, guideRequest)
    const result = await idempotent(
      db,
      actor.id,
      `build-guide:${projectId}`,
      context.req.header('Idempotency-Key'),
      input,
      async (tx) => {
        const project = await authorize(tx, actor, projectId, 'edit')
        const [usage] =
          await tx`SELECT count(*)::int AS count FROM ai_usage WHERE actor_id=${actor.id} AND created_at>now()-interval '24 hours'`
        if (usage.count >= config.AI_DAILY_LIMIT)
          throw new ApiError(429, 'AI_QUOTA', 'Your daily design allowance is used')
        const jobId = await enqueue(tx, actor, projectId, 'build.guide', input, context.get('requestId'))
        await tx`UPDATE jobs SET max_attempts=1 WHERE id=${jobId}`
        await tx`INSERT INTO ai_usage(actor_id,team_id,project_id,job_id,model,kind) VALUES
          (${actor.id},${project.team_id},${projectId},${jobId},${config.GEMINI_MODEL_AGENT || 'gemini-4-argon'},'build.guide')`
        return { jobId }
      },
    )
    services.requestedAnalysis?.start(result.jobId)
    return context.json(result, 202)
  })
  return routes
}
