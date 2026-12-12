import type { GuidePayload } from './prompt'

export type GuideReply = { text: string; usage?: Record<string, number | undefined> }
export interface GuideProvider {
  narrate(model: string, payload: GuidePayload, signal: AbortSignal): Promise<GuideReply>
}

export type { GeminiProvider } from '../ai/gemini'
