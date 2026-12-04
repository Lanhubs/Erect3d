import { providerFetch } from '../ai/fetch'
import { classifyFailure } from '../ai/provider'
import { GoogleGenAI } from '@google/genai'
import { buildGuidePrompt, guideInstructions, type GuidePayload } from './prompt'

export type GuideReply = { text: string; usage?: Record<string, number | undefined> }
export interface GuideProvider {
  narrate(model: string, payload: GuidePayload, signal: AbortSignal): Promise<GuideReply>
}

/** Thin Gemini wrapper: text in, text out, failures classified like every other AI call. */
export class GeminiGuideProvider implements GuideProvider {
  private client: GoogleGenAI
  constructor(key: string, fetcher: typeof providerFetch = providerFetch) {
    this.client = new GoogleGenAI({ apiKey: key, httpOptions: { fetch: fetcher } })
  }
  async narrate(model: string, payload: GuidePayload, signal: AbortSignal): Promise<GuideReply> {
    try {
      const response = await this.client.models.generateContent({
        model,
        contents: buildGuideContents(payload),
        config: {
          systemInstruction: guideInstructions,
          abortSignal: signal,
          temperature: 0.4,
          maxOutputTokens: 8192,
        },
      })
      const text = response.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought && part.text)
        .map((part) => part.text)
        .join('\n')
      if (!text) return { text: '', usage: usageOf(response.usageMetadata) }
      return { text, usage: usageOf(response.usageMetadata) }
    } catch (error) {
      throw classifyFailure(error)
    }
  }
}

const buildGuideContents = (payload: GuidePayload) => [
  { role: 'user' as const, parts: [{ text: buildGuidePrompt(payload) }] },
]

const usageOf = (metadata?: {
  promptTokenCount?: number
  candidatesTokenCount?: number
  totalTokenCount?: number
}) =>
  metadata
    ? {
        promptTokens: metadata.promptTokenCount,
        outputTokens: metadata.candidatesTokenCount,
        totalTokens: metadata.totalTokenCount,
      }
    : undefined
