import { setTimeout as delay } from 'node:timers/promises'
import type { Fetcher } from './fetch'

function dnsFailure(error: unknown): boolean {
  for (let depth = 0; error && typeof error === 'object' && depth < 4; depth++) {
    const item = error as { code?: string; message?: string; cause?: unknown }
    if (
      ['ENOTFOUND', 'EAI_AGAIN'].includes(item.code || '') ||
      /getaddrinfo.*(?:enotfound|eai_again)/i.test(item.message || '')
    )
      return true
    error = item.cause
  }
  return false
}

export function createQwenFetch(baseFetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = globalThis.fetch): (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  return async (input, init) => {
    for (let attempt = 0; ; attempt++) {
      init?.signal?.throwIfAborted()
      try {
        // For chat/completions requests, add enable_thinking to the request body
        if (init?.method === 'POST' && typeof init.body === 'string') {
          try {
            const body = JSON.parse(init.body)
            if (body.model && typeof body.model === 'string' && body.model.includes('qwen')) {
              body.enable_thinking = true
              init.body = JSON.stringify(body)
            }
          } catch {
            // Ignore JSON parse errors
          }
        }
        return await globalThis.fetch(input, init)
      } catch (error) {
        throw error
      }
    }
  }
}

export const qwenFetch = createQwenFetch()