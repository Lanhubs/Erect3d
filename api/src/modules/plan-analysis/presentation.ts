// Public contract: keep review data, never expose provider configuration or database internals.
// The settings a request was made with are the client's own business; the response carries the
// review, not the request.
export function presentAnalysis(row: any, currentPromptVersion: number) {
  return {
    id: row.id,
    status: row.status,
    job_status: row.job_status,
    failure_code: row.failure_code,
    created_at: row.created_at,
    started_at: row.started_at,
    completed_at: row.completed_at,
    model_revision: row.model_revision,
    isCurrent: row.prompt_version === currentPromptVersion,
    result: row.result
      ? {
          proposal: row.result.proposal,
          quality: row.result.quality,
          calibration: row.result.calibration,
          dimensions: row.result.dimensions,
        }
      : null,
  }
}
