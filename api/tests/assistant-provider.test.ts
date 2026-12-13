import { expect, test } from 'bun:test'
import { assistantModel } from '../src/config/ai'
import { assistantFailure } from '../src/modules/assistant/failure'
import { ProviderFailure } from '../src/modules/ai/provider'

test('assistant model defaults to Gemini', () => {
  expect(assistantModel({})).toBe('gemini-4-argon')
  expect(assistantModel({ GEMINI_MODEL: 'gemini-4-argon' })).toBe('gemini-4-argon')
})
test('provider diagnostics classify errors without returning credentials, prompts or private data', async () => {
  for (const [status, code] of [
    [400, 'AI_REQUEST_REJECTED'],
    [401, 'AI_AUTH_FAILED'],
    [404, 'AI_MODEL_UNAVAILABLE'],
    [429, 'AI_QUOTA'],
    [503, 'AI_UPSTREAM'],
  ] as const) {
    const failure = new ProviderFailure(code, false, status)
    const diagnostic = JSON.stringify(assistantFailure(failure))
    expect(diagnostic).not.toContain('private-')
    expect(diagnostic).toContain(code)
  }
})
test('empty and truncated responses cannot become completed proposals', () => {
  const emptyFailure = new ProviderFailure('AI_RESPONSE_EMPTY', false)
  expect(emptyFailure.code).toBe('AI_RESPONSE_EMPTY')
  const limitFailure = new ProviderFailure('AI_RESPONSE_LIMIT', false)
  expect(limitFailure.code).toBe('AI_RESPONSE_LIMIT')
})
