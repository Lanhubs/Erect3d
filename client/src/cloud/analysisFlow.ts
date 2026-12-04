import { api } from './api'
import { getTask } from './cache'
import { sameRequestSettings, type AnalysisSettings, type RequestOptions } from './analysisSettings'

/** The request the client made, kept in its own task cache so the settings stay with it. */
export type AnalysisTask = {
  input?: {
    options?: Partial<AnalysisSettings>
    [field: string]: unknown
  }
  key: string
  analysisId?: string
}

/**
 * The analysis the panel can carry on with: the one this client started, or the one the server
 * holds for these exact settings. A result made with another architecture, reference or region
 * describes another plan, so it is not carried on with.
 */
export async function resumableAnalysis(input: {
  projectId: string
  sourceId: string
  levelId: string
  taskKey: string
  options: RequestOptions
  settings: AnalysisSettings
  revision?: number
  check: () => void
}): Promise<{ analysisId: string; status: string; recorded?: Partial<AnalysisSettings> } | undefined> {
  let task = await getTask<AnalysisTask>(input.taskKey)
  input.check()
  if (!task?.analysisId) {
    const query = new URLSearchParams({ sourceId: input.sourceId, levelId: input.levelId })
    query.set('options', JSON.stringify(input.options))
    const recent = await api.request<{ analysisId: string } | null>(
      `/projects/${input.projectId}/analysis?${query}`,
    )
    input.check()
    if (recent?.analysisId) task = { input: undefined, key: '', analysisId: recent.analysisId }
  }
  if (!task?.analysisId) return undefined
  const result = await api.request<{
    status: string
    isCurrent?: boolean
    prompt_version?: number
    currentPromptVersion?: number
    model_revision?: string
    result?: { quality?: { status: string } }
  }>(`/analysis/${task.analysisId}`)
  input.check()
  const current =
    (result.isCurrent ??
      (result.currentPromptVersion === undefined || result.prompt_version === result.currentPromptVersion)) &&
    (result.model_revision === undefined || Number(result.model_revision) === input.revision) &&
    sameRequestSettings(task.input?.options, input.settings)
  if (
    !current ||
    !['pending', 'ready'].includes(result.status) ||
    result.result?.quality?.status === 'blocked'
  )
    return undefined
  if (result.status === 'pending') await api.request(`/analysis/${task.analysisId}/resume`, 'POST')
  input.check()
  return { analysisId: task.analysisId, status: result.status, recorded: task.input?.options }
}
