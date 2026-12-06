import { expect, test } from 'bun:test'
import { QwenEditingProvider, assistantModel } from '../src/modules/assistant/provider'
import { editingTools } from '../src/modules/assistant/tools'
import { assistantFailure } from '../src/modules/assistant/failure'
import type { Content } from '../src/modules/assistant/provider'
type Transport = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

const history: Content[] = [{ role: 'user', parts: [{ text: 'Furnish this floor' }] }]
test('Qwen Max uses supported generation settings and preserves signed function history', async () => {
  const requests: any[] = []
  const transport = (async (_url: unknown, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)))
    return Response.json({
      choices: [
        {
          finish_reason: 'STOP',
          message: {
            role: 'assistant',
            tool_calls: [
              {
                id: 'call-1',
                type: 'function',
                function: { name: 'inspect_model', arguments: '{}' },
              },
            ],
          },
        },
      ],
      usage: { total_tokens: 12 },
    })
  }) as Transport
  const provider = new QwenEditingProvider('fake-test-key', transport)
  const first = await provider.next('qwen3.8-max', history, editingTools, AbortSignal.timeout(1000))
  await provider.next(
    'qwen3.8-max',
    [
      ...history,
      first.content,
      {
        role: 'tool',
        tool_call_id: 'call-1',
        content: JSON.stringify({ floors: [] }),
      },
    ],
    editingTools,
    AbortSignal.timeout(1000),
  )
  expect(requests[0].temperature).toBeUndefined()
  expect(requests[0].max_tokens).toBe(32768)
  expect(requests[0].extra_body.enable_thinking).toBe(true)
  expect(requests[1].messages[1].tool_calls[0].id).toBe('call-1')
  expect(requests[1].messages[2].tool_call_id).toBe('call-1')
  expect(first.usage?.totalTokens).toBe(12)
  expect(assistantModel({})).toBe('qwen3.8-max')
  expect(assistantModel({ QWEN_MODEL_AGENT: 'qwen3.8-max' })).toBe('qwen3.8-max')
})
test('explicit older model retains its supported settings', async () => {
  let body: any
  const provider = new QwenEditingProvider('fake-test-key', (async (_url: unknown, init: RequestInit) => {
    body = JSON.parse(String(init.body))
    return Response.json({ choices: [{ message: { role: 'assistant', content: 'Which room?' } }] })
  }) as Transport)
  await provider.next('qwen3.8-max', history, editingTools, AbortSignal.timeout(1000))
  expect(body.temperature).toBe(0)
  expect(body.max_tokens).toBe(32768)
  expect(body.extra_body.enable_thinking).toBe(true)
})
test('provider diagnostics classify errors without returning credentials, prompts or private data', async () => {
  for (const [status, code] of [
    [400, 'AI_REQUEST_REJECTED'],
    [401, 'AI_AUTH_FAILED'],
    [404, 'AI_MODEL_UNAVAILABLE'],
    [429, 'AI_QUOTA'],
    [503, 'AI_UPSTREAM'],
  ] as const) {
    const provider = new QwenEditingProvider('private-key', (async () =>
      Response.json(
        {
          error: { code: status, message: 'private-key private-prompt private-document', status: 'FAILED' },
        },
        { status },
      )) as Transport)
    let failure: unknown
    try {
      await provider.next('qwen3.8-max', history, editingTools, AbortSignal.timeout(1000))
    } catch (error) {
      failure = error
    }
    expect((failure as any).code).toBe(code)
    const diagnostic = JSON.stringify(assistantFailure(failure))
    expect(diagnostic).not.toContain('private-')
    expect(diagnostic).toContain(code)
  }
})
test('empty and truncated responses cannot become completed proposals', async () => {
  for (const [response, code] of [
    [{ choices: [] }, 'AI_RESPONSE_EMPTY'],
    [
      { choices: [{ finish_reason: 'length', message: { content: 'Partial' } }] },
      'AI_RESPONSE_LIMIT',
    ],
  ] as const) {
    const provider = new QwenEditingProvider('fake-test-key', (async () =>
      Response.json(response)) as Transport)
    await expect(
      provider.next('qwen3.8-max', history, editingTools, AbortSignal.timeout(1000)),
    ).rejects.toMatchObject({ code })
  }
})