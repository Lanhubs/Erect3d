/**
 * Single source of truth for the active AI model names.
 *
 * `AI_PROVIDER` is an explicit deployment choice. Never infer the provider from
 * which API key happens to be present: a stray key must not silently redirect
 * every reconstruction to a different interpreter.
 */
export type AiModelConfig = {
  AI_PROVIDER?: 'gemini' | 'qwen' | 'kimi'
  GEMINI_MODEL?: string
  KIMI_MODEL?: string
  KIMI_MODEL_BASIC?: string
  QWEN_MODEL?: string
}

export const isGemini = (config: AiModelConfig) => config.AI_PROVIDER === 'gemini'

export const isKimi = (config: AiModelConfig) => config.AI_PROVIDER === 'kimi'

/** Model for full-plan reconstruction and other high-value interpretation passes. */
export const planModel = (config: AiModelConfig) =>
  isGemini(config)
    ? config.GEMINI_MODEL || 'gemini-4-argon'
    : isKimi(config)
      ? config.KIMI_MODEL || 'kimi-k3.1-pro'
      : config.QWEN_MODEL || 'qwen3.8-max'

/** Cheaper model for small classification passes; falls back to the main model. */
export const fastPlanModel = (config: AiModelConfig) =>
  isGemini(config)
    ? config.GEMINI_MODEL || 'gemini-4-argon'
    : isKimi(config)
      ? config.KIMI_MODEL_BASIC || config.KIMI_MODEL || 'kimi-k3.1-pro'
      : config.QWEN_MODEL || 'qwen3.8-max'

/** Model used for the assistant editor and the build-guide narrative. */
export const assistantModel = planModel
