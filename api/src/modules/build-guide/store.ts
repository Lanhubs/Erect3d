import type { Database } from '../../db/connection'
import { newId } from '../../security/tokens'
import type { GuideNarrative } from './prompt'

export type SavedConstructionGuide = {
  id: string
  projectId: string
  actorId: string
  buildingId: string
  modelRevision: number
  plan: unknown
  estimate: unknown
  narrative: GuideNarrative | null
  jobId: string | null
  createdAt: string
}

type GuideRow = {
  id: string
  project_id: string
  actor_id: string
  building_id: string
  model_revision: number | string
  plan: unknown
  estimate: unknown
  narrative: GuideNarrative | null
  job_id: string | null
  created_at: Date | string
}

function mapRow(row: GuideRow): SavedConstructionGuide {
  return {
    id: row.id,
    projectId: row.project_id,
    actorId: row.actor_id,
    buildingId: row.building_id,
    modelRevision: Number(row.model_revision),
    plan: row.plan,
    estimate: row.estimate,
    narrative: row.narrative ?? null,
    jobId: row.job_id ?? null,
    createdAt: new Date(row.created_at).toISOString(),
  }
}

export async function saveConstructionGuide(
  db: Database,
  input: {
    id?: string
    projectId: string
    actorId: string
    buildingId: string
    modelRevision: number
    plan: unknown
    estimate: unknown
    narrative?: GuideNarrative | null
    jobId?: string | null
  },
): Promise<SavedConstructionGuide> {
  const id = input.id ?? newId('guide')
  const [row] = await db<GuideRow[]>`INSERT INTO construction_guides(
      id, project_id, actor_id, building_id, model_revision, plan, estimate, narrative, job_id
    ) VALUES (
      ${id},
      ${input.projectId},
      ${input.actorId},
      ${input.buildingId},
      ${input.modelRevision},
      ${input.plan}::jsonb,
      ${input.estimate}::jsonb,
      ${input.narrative ?? null}::jsonb,
      ${input.jobId ?? null}
    ) RETURNING *`
  return mapRow(row)
}

export async function listConstructionGuides(db: Database, projectId: string, limit = 20) {
  const rows = await db<GuideRow[]>`SELECT * FROM construction_guides
    WHERE project_id=${projectId}
    ORDER BY created_at DESC
    LIMIT ${limit}`
  return rows.map(mapRow)
}

export async function getConstructionGuide(db: Database, projectId: string, guideId: string) {
  const [row] = await db<GuideRow[]>`SELECT * FROM construction_guides
    WHERE project_id=${projectId} AND id=${guideId}`
  return row ? mapRow(row) : null
}
