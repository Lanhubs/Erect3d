import type { Database } from '../../db/connection'
import { analysisOptions } from '../../contracts/analysis'
import { jsonValue, parse } from '../../contracts/http'
import { promptVersion } from '../ai/gemini'

/**
 * The analysis a client can resume: the one made for this source and level, at the current
 * revision and prompt version, and — when the client states the settings it would use now — made
 * with exactly those settings. The answer therefore never has to carry them back.
 */
export async function recentAnalysis(
  db: Database,
  input: { projectId: string; sourceId: string; levelId: string; settings?: string },
) {
  const wanted = input.settings ? parse(analysisOptions, jsonValue(input.settings)) : undefined
  const engine = wanted?.engine ?? null,
    purpose = wanted?.purpose ?? null,
    designMode = wanted?.designMode ?? null,
    reference = wanted?.styleReferenceAssetId ?? null,
    region = wanted?.region ? JSON.stringify(wanted.region) : null
  const [row] =
    await db`SELECT a.id AS "analysisId",a.status FROM analyses a JOIN jobs j ON j.id=a.id JOIN projects p ON p.id=a.project_id
    WHERE a.project_id=${input.projectId} AND j.payload->>'sourceId'=${input.sourceId} AND j.payload->>'levelId'=${input.levelId}
    AND a.prompt_version=${promptVersion} AND a.status IN ('pending','ready') AND (j.payload->'context'->>'revision')::bigint=p.revision
    AND (${wanted === undefined}::boolean OR (
      a.options->>'engine' IS NOT DISTINCT FROM ${engine}::text AND
      a.options->>'purpose' IS NOT DISTINCT FROM ${purpose}::text AND
      a.options->>'designMode' IS NOT DISTINCT FROM ${designMode}::text AND
      a.options->>'styleReferenceAssetId' IS NOT DISTINCT FROM ${reference}::text AND
      a.options->'region' IS NOT DISTINCT FROM ${region}::jsonb
    ))
    ORDER BY a.created_at DESC LIMIT 1`
  return row || null
}
