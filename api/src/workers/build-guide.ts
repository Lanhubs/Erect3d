import type { Database } from '../db/connection'
import type { Config } from '../config/env'
import { log } from '../logging'
import type { GuideJobPayload } from '../modules/build-guide/service'
import { runGuideNarrative } from '../modules/build-guide/service'
import type { GuideNarrative } from '../modules/build-guide/prompt'
import type { GuideProvider } from '../modules/build-guide/provider'

/** Runs the queued build-guide narrative job and returns the validated result for the jobs table. */
export async function buildGuideNarrative(
  db: Database,
  config: Config,
  provider: GuideProvider | undefined,
  projectId: string,
  payload: GuideJobPayload,
  requestId: string,
  signal: AbortSignal,
  meta?: { actorId?: string; jobId?: string },
): Promise<GuideNarrative> {
  const result = await runGuideNarrative(db, config, provider, projectId, payload, signal, meta)
  log('build_guide.narrated', { requestId, projectId, sections: result.sections.length })
  return result
}
