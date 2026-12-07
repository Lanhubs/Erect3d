import { qwenFetch } from '../ai/qwen-fetch'
import { classifyFailure } from '../ai/provider'
import { OpenAI } from 'openai'
import { buildGuidePrompt, guideInstructions, type GuidePayload } from './prompt'

export type GuideReply = { text: string; usage?: Record<string, number | undefined> }
export interface GuideProvider {
  narrate(model: string, payload: GuidePayload, signal: AbortSignal): Promise<GuideReply>
}

/** Thin Qwen wrapper: text in, text out, failures classified like every other AI call. */
export class QwenGuideProvider implements GuideProvider {
  private client: OpenAI

  constructor(key: string, baseURL?: string) {
    this.client = new OpenAI({
      apiKey: key,
      baseURL: baseURL || 'https://token-plan.maas.qwencloudapi.com/compatible-mode/v1',
      httpAgent: qwenFetch as any,
    })
  }

  async narrate(model: string, payload: GuidePayload, signal: AbortSignal): Promise<GuideReply> {
    try {
      const response = await this.client.chat.completions.create(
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
      if (!text) return { text: '', usage: usageOf(response.usage) }

      return { text, usage: usageOf(response.usage) }
    } catch (error) {
      throw classifyFailure(error)
    }
  }
}

const buildGuideContents = (payload: GuidePayload) => [
  { role: 'user' as const, parts: [{ text: buildGuidePrompt(payload) }] },
]

const usageOf = (metadata?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }) =>
  metadata
    ? {
        promptTokens: metadata.prompt_tokens,
        outputTokens: metadata.completion_tokens,
        totalTokens: metadata.total_tokens,
      }
    : undefined
