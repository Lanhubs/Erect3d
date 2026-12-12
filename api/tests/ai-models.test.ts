import { expect, test } from 'bun:test'
import { assistantModel, fastPlanModel, planModel } from '../src/config/ai'

test('the active provider comes from AI_PROVIDER, never from whichever key exists', () => {
  const both = {
    AI_PROVIDER: 'gemini' as const,
    GEMINI_MODEL: 'gemini-2.5-pro',
    KIMI_MODEL: 'kimi-k3.1-pro',
    KIMI_MODEL_BASIC: 'kimi-k3.1-pro-highspeed',
  }
  expect(planModel(both)).toBe('gemini-2.5-pro')
  expect(fastPlanModel(both)).toBe('gemini-2.5-pro')
  expect(assistantModel(both)).toBe('gemini-2.5-pro')
  expect(planModel({ ...both, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro')
  expect(fastPlanModel({ ...both, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro-highspeed')
  expect(assistantModel({ ...both, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro')
  // An omitted provider keeps the documented Gemini default.
  expect(planModel({ KIMI_MODEL: 'kimi-k3.1-pro' })).toBe('gemini-2.5-pro')
})
test('gemini model selection takes precedence over any stray key', () => {
  const withKeys = {
    AI_PROVIDER: 'gemini' as const,
    GEMINI_MODEL: 'gemini-2.5-pro',
    KIMI_MODEL: 'kimi-k3.1-pro',
  }
  expect(planModel(withKeys)).toBe('gemini-2.5-pro')
  expect(fastPlanModel(withKeys)).toBe('gemini-2.5-pro')
  expect(assistantModel(withKeys)).toBe('gemini-2.5-pro')
  // A gemini key alone must not switch to gemini when provider is explicitly kimi.
  expect(planModel({ ...withKeys, AI_PROVIDER: 'kimi' })).toBe('kimi-k3.1-pro')
  // Default model when no GEMINI_MODEL is set.
  expect(planModel({ AI_PROVIDER: 'gemini' as const })).toBe('gemini-2.5-pro')
})
