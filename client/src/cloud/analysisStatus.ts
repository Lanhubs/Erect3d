const stages: Record<string, string> = {
  'read-source-text': 'Reading room labels, dimensions and drawing notes',
  'measure-source': 'Measuring the original drawing',
  'reconstruct-model': 'Reading the complete plan and building its geometry',
  'reconstruct-regions': 'Reading detailed regions in parallel',
  'reconstruct-region-1': 'Tracing the upper-left region',
  'reconstruct-region-2': 'Tracing the upper-right region',
  'reconstruct-region-3': 'Tracing the lower-left region',
  'reconstruct-region-4': 'Tracing the lower-right region',
  'global-understanding': 'Reading the drawing and scale',
  structure: 'Tracing walls and columns',
  openings: 'Identifying doors and windows',
  'rooms-labels': 'Mapping rooms and labels',
  circulation: 'Checking stairs and circulation',
  'furniture-fixtures': 'Reading fixtures and furniture',
  fixtures: 'Reading fixed fixtures',
  consistency: 'Checking the whole floor plan',
  'model-repair': 'Connecting and validating the 3D geometry',
  'architecture-completion': 'Preparing design alternatives',
  'model-validation': 'Checking and repairing the generated model',
  'validated-model-repair-1': 'Correcting geometry from server checks',
  'validated-model-repair-2': 'Rechecking geometry corrections',
  'detail-1': 'Reading fine details in the upper left',
  'detail-2': 'Reading fine details in the upper right',
  'detail-3': 'Reading fine details in the lower left',
  'detail-4': 'Reading fine details in the lower right',
  'native-measurement-audit': 'Checking fine partitions against the original pixels',
  'native-measurement-audit-1': 'Checking fine partitions · batch 1',
  'native-measurement-audit-2': 'Checking fine partitions · batch 2',
  'native-measurement-audit-3': 'Checking fine partitions · batch 3',
  'native-measurement-audit-4': 'Checking fine partitions · batch 4',
}
const failures: Record<string, string> = {
  AI_AUTH_FAILED: 'Cloud interpretation could not authenticate right now. Please try again later.',
  AI_MODEL_UNAVAILABLE: 'Plan interpretation is temporarily unavailable. Please try again shortly.',
  AI_QUOTA: 'Interpretation demand is high right now. The server will retry eligible requests.',
  AI_TIMEOUT: 'Interpretation timed out. Your original file and current model are preserved. You can retry.',
  BUILDING_TYPE_UNSUPPORTED:
    'Arena and stadium reconstruction has been retired. Upload a residential, commercial or institutional building plan.',
  AI_REQUEST_REJECTED: 'This floor plan format could not be processed. Try another image or PDF page.',
  AI_NETWORK: 'Could not reach cloud interpretation right now. Please check your connection and retry.',
  STORAGE_UNAVAILABLE: 'The server could not retrieve the original file from storage. Please retry shortly.',
  AI_SCHEMA_MISMATCH: 'Interpretation returned an incomplete result. Start another reconstruction.',
  AI_SCHEMA_REJECTED: 'Interpretation could not validate this drawing. Start another reconstruction.',
  AI_INVALID_JSON: 'Interpretation returned an unreadable result. Start another reconstruction.',
  AI_NO_STRUCTURE:
    'No usable walls were found. No building was generated; try a clearer plan or another reconstruction.',
  AI_REFUSED: 'No interpretation could be produced for this drawing.',
  AI_UNAVAILABLE: 'Plan reconstruction is temporarily unavailable right now.',
  AI_CLIENT_ERROR: 'Could not complete the reconstruction request. Start another reconstruction.',
  LEASE_EXHAUSTED: 'Server processing was interrupted too many times. Start another reconstruction.',
  AI_UPSTREAM: 'Cloud interpretation is temporarily busy. The server will retry eligible requests.',
  AI_IMAGE_LIMIT:
    'The original image exceeds the maximum supported input limit. It was kept intact; no reduced-quality copy was sent.',
}
export type AnalysisState = {
  status: string
  job_status: string
  failure_code?: string
  created_at?: string
  progress?: { completed: string[]; stages: string[]; current: string }
}
export function analysisStatus(analysis?: AnalysisState) {
  if (!analysis) return 'Loading reconstruction…'
  if (analysis.status === 'failed' || analysis.job_status === 'failed')
    return (
      failures[analysis.failure_code || ''] ||
      `Reconstruction failed (${analysis.failure_code || 'unknown error'}). Your current model is unchanged.`
    )
  if (analysis.status === 'cancelled') return 'Reconstruction cancelled. Your current model is unchanged.'
  if (analysis.status === 'accepted') return 'Reconstruction applied. Undo restores the previous model.'
  if (analysis.status === 'ready') return 'Your reconstruction is ready to review.'
  if (analysis.job_status === 'queued') {
    if (analysis.failure_code)
      return `Retrying reconstruction. ${failures[analysis.failure_code] || analysis.failure_code}`
    if (analysis.created_at && Date.now() - Date.parse(analysis.created_at) > 60000)
      return 'Waiting for server processing. Resume reconstruction; production deployments need the analysis worker running.'
    return 'Preparing reconstruction on the server…'
  }
  const progress = analysis.progress
  return `${stages[progress?.current || ''] || 'Interpreting the floor plan'}${progress ? ` · ${progress.completed.length}/${progress.stages.length} stages complete` : ''}…`
}
