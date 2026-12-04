import type { Candidate } from '../../../api/src/contracts/analysis'
import type { Region } from './EvidenceControls'

/**
 * The settings one analysis was requested with. The client holds them, because it made the
 * request; the server answers with the review, not with the request.
 */
export type AnalysisSettings = {
  engine: 'backend' | 'hybrid'
  purpose: 'interpret' | 'enhance' | 'rebuild'
  designMode?: 'creative' | 'faithful'
  styleReferenceAssetId?: string
  region?: Region
}

/** The options a request carries, as the panel holds them. */
export type RequestOptions = {
  mode: string
  complex: boolean
  region?: Region
  purpose: 'interpret' | 'enhance' | 'rebuild'
  engine: 'backend' | 'hybrid'
  strategy: 'direct' | 'detailed'
  designMode: 'creative' | 'faithful'
  styleReferenceAssetId?: string
  architectureCompletion: boolean
  cloudConsent: true
}

/**
 * The options and the settings one panel state describes: what the next request would carry and
 * what that request would be recognised by.
 */
export function panelSettings(input: {
  mode: string
  complex: boolean
  region?: Region
  purpose: RequestOptions['purpose']
  engine: RequestOptions['engine']
  strategy: RequestOptions['strategy']
  designMode: RequestOptions['designMode']
  architectureCompletion: boolean
  referenceAssetId?: string
}) {
  const options: RequestOptions = {
    mode: input.mode,
    complex: input.complex,
    region: input.region,
    purpose: input.purpose,
    engine: input.engine,
    strategy: input.strategy,
    designMode: input.designMode,
    styleReferenceAssetId: input.referenceAssetId,
    architectureCompletion: input.architectureCompletion,
    cloudConsent: true,
  }
  const settings: AnalysisSettings = {
    engine: input.engine,
    purpose: input.purpose,
    designMode: input.designMode,
    styleReferenceAssetId: input.referenceAssetId,
    region: input.region,
  }
  return { options, settings }
}

/**
 * Two settings describe the same plan only when the architecture, the design reference and the
 * region agree. A request the client no longer remembers describes nothing, so it matches.
 */
export function sameRequestSettings(
  requested: Partial<AnalysisSettings> | undefined,
  current: AnalysisSettings,
): boolean {
  if (!requested) return true
  if (requested.styleReferenceAssetId !== current.styleReferenceAssetId) return false
  if (requested.designMode && requested.designMode !== current.designMode) return false
  return (['x', 'y', 'width', 'height'] as const).every(
    (key) => requested.region?.[key] === current.region?.[key],
  )
}

/**
 * The settings one request carried, as the client recorded them at the time. A request the client
 * no longer remembers was matched by the server against these settings, so they stand for it.
 */
export function recordedSettings(
  options: Partial<AnalysisSettings> | undefined,
  current: AnalysisSettings,
): AnalysisSettings {
  if (!options) return current
  return {
    engine: options.engine || current.engine,
    purpose: options.purpose || current.purpose,
    designMode: options.designMode || current.designMode,
    styleReferenceAssetId: options.styleReferenceAssetId,
    region: options.region,
  }
}

/** The request body one analysis is started with. */
export function analysisRequest(input: {
  assetId: string
  sourceId: string
  sourcePage?: number
  levelId: string
  calibration: unknown
  alignment: unknown
  deterministicCandidates: Candidate[]
  options: RequestOptions
}) {
  return {
    sourceAssetId: input.assetId,
    sourceId: input.sourceId,
    levelId: input.levelId,
    page: input.sourcePage,
    calibration: input.calibration,
    alignment: input.alignment,
    deterministicCandidates: input.deterministicCandidates,
    options: input.options,
  }
}

/** The lookup states the settings, so the server can answer with the analysis that used them. */
export function recentQuery(sourceId: string, levelId: string, options: RequestOptions) {
  const query = new URLSearchParams({ sourceId, levelId })
  query.set('options', JSON.stringify(options))
  return query
}
