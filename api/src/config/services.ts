import type { Config } from './env'
import { connect, type Database } from '../db/connection'
import { PrivateR2, type ObjectStore } from '../storage/objects'
import { PrivateFilesystem } from '../storage/filesystem'
import { RateLimiter } from '../security/rate-limit'
import { Metrics } from '../middleware/observability'
import { Hub } from '../realtime/hub'
import { GeminiProvider } from '../modules/ai/gemini'
import { QwenProvider } from '../modules/ai/qwen'
import type { PlanIntelligenceProvider } from '../modules/ai/provider'
import { Readiness } from '../middleware/readiness'
import type { TelemetrySink } from '../middleware/telemetry'
import { OtlpSink } from '../middleware/otlp'
import { configureLogging } from '../logging'
import { RequestedAnalysis } from '../workers/requested-analysis'
import type { EditingProvider } from '../modules/assistant/provider'
import type { GuideProvider } from '../modules/build-guide/provider'
export type Services = ReturnType<typeof createServices>
export function createServices(
  config: Config,
  overrides: {
    db?: Database
    store?: ObjectStore
    provider?: PlanIntelligenceProvider
    editingProvider?: EditingProvider
    guideProvider?: GuideProvider
    telemetry?: TelemetrySink
  } = {},
) {
  configureLogging(config.LOG_LEVEL)
  const db = overrides.db || connect(config)
  const store =
    overrides.store ||
    (config.STORAGE_BACKEND === 'filesystem'
      ? new PrivateFilesystem(config.STORAGE_ROOT!, config.STORAGE_SIGNING_KEY!)
      : config.R2_BUCKET
        ? new PrivateR2(config)
        : undefined)
  const aiConfigured =
    config.AI_PROVIDER === 'kimi'
      ? Boolean(config.MOONSHOT_API_KEY)
      : config.AI_PROVIDER === 'qwen'
        ? Boolean(config.DASHSCOPE_API_KEY)
        : Boolean(config.GEMINI_API_KEY)
  const provider =
    overrides.provider ||
    (aiConfigured
      ? config.AI_PROVIDER === 'gemini'
        ? new GeminiProvider()
        : new QwenProvider()
      : undefined)
  const editingProvider =
    overrides.editingProvider ||
    (aiConfigured
      ? (provider as unknown as EditingProvider)
      : undefined)
  // The build guide's AI layer is opt-in per deployment (GUIDE_AI_ENABLED) so a
  // borrowed key can never be spent by accident.
  const guideProvider =
    overrides.guideProvider ||
    (aiConfigured && config.GUIDE_AI_ENABLED === 'true'
      ? (provider as unknown as GuideProvider)
      : undefined)
  const telemetry =
    overrides.telemetry ||
    (config.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT
      ? new OtlpSink(config.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT, config.OTEL_SERVICE_NAME)
      : undefined)
  const metrics = new Metrics(telemetry),
    limits = new RateLimiter(db, config),
    hub = new Hub(db, config, metrics)
  const readiness = new Readiness(db, config, limits, store)
  const requestedAnalysis =
    config.NODE_ENV === 'development'
      ? new RequestedAnalysis(db, config, store, provider, metrics, editingProvider, guideProvider)
      : undefined
  return {
    config,
    db,
    store,
    provider,
    editingProvider,
    guideProvider,
    metrics,
    limits,
    hub,
    readiness,
    requestedAnalysis,
  }
}
