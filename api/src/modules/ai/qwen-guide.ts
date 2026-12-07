import { guideInstructions, buildGuidePrompt, type GuidePayload } from '../build-guide/prompt'
import type { GuideReply } from '../build-guide/provider'
import { classifyFailure } from './provider'
import { usageOf } from './qwen-helpers'

export async function handleNarrate(
  client: any,
  model: string,
  payload: GuidePayload,
  signal: AbortSignal,
): Promise<GuideReply> {
  try {
    const response = await client.chat.completions.create(
      {
        model,
        messages: [
          { role: 'system', content: guideInstructions },
          { role: 'user', content: buildGuidePrompt(payload) },
        ] as any,
        temperature: 0.4,
        max_tokens: 8192,
        stream: false,
      },
      { signal },
    )

    const text = response.choices[0]?.message?.content
    console.log('[qwen] GUIDE RAW RESPONSE', model, text)
    if (!text) return { text: '', usage: usageOf(response.usage) }

    return { text, usage: usageOf(response.usage) }
  } catch (error) {
    console.log('[qwen] GUIDE ERROR', model, error instanceof Error ? error.message : String(error))
    throw classifyFailure(error)
  }
}
