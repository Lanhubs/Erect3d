import { expect, test } from 'bun:test'
import { assistantModel, fastPlanModel, planModel } from '../src/config/ai'

test('the active provider comes from AI_PROVIDER, never from whichever key exists', () => {
  const both = {
    AI_PROVIDER: 'qwen' as const,
    KIMI_MODEL: 'kimi-k3.1-pro',
    KIMI_MODEL_BASIC: 'kimi-k3.1-pro-highspeed',
    QWEN_MODEL: 'qwen3.8-max',
  }
  expect(planModel(both)).toBe('qwen3.8-max')
  expect(fastPlanModel(both)).toBe('qwen3.8-max')
  expect(assistantModel(both)).toBe('qwen3.8-max')
  expect(planModel({ ...both, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro')
  expect(fastPlanModel({ ...both, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro-highspeed')
  expect(assistantModel({ ...both, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro')
  // An omitted provider keeps the documented Qwen default.
  expect(planModel({ KIMI_MODEL: 'kimi-k3.1-pro' })).toBe('qwen3.8-max')
})
test('gemini model selection takes precedence over any stray key', () => {
  const withKeys = {
    AI_PROVIDER: 'gemini' as const,
    GEMINI_MODEL: 'gemini-4-argon',
    DASHSCOPE_API_KEY: 'sk-dummy',
    QWEN_MODEL: 'qwen3.8-max',
    MOONSHOT_API_KEY: 'sk-ms-dummy',
    KIMI_MODEL: 'kimi-k3.1-pro',
  }
  expect(planModel(withKeys)).toBe('gemini-4-argon')
  expect(fastPlanModel(withKeys)).toBe('gemini-4-argon')
  expect(assistantModel(withKeys)).toBe('gemini-4-argon')
  // A gemini key alone must not switch to gemini when provider is explicitly qwen.
  expect(planModel({ ...withKeys, AI_PROVIDER: 'qwen' })).toBe('qwen3.8-max')
  // A gemini key alone must not switch to gemini when provider is explicitly kimi.
  expect(planModel({ ...withKeys, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro')
  // Default model when no GEMINI_MODEL is set.
  expect(planModel({ AI_PROVIDER: 'gemini' as const })).toBe('gemini-4-argon')
})
