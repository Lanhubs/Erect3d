import dns from 'node:dns'
import https from 'node:https'
import { setTimeout as delay } from 'node:timers/promises'

const dnsCache = new Map<string, { address: string; expiresAt: number }>()
const publicResolver = new dns.promises.Resolver()
publicResolver.setServers(['1.1.1.1', '8.8.8.8'])

async function resolveIpv4(hostname: string): Promise<string> {
  const cached = dnsCache.get(hostname)
  if (cached && cached.expiresAt > Date.now()) return cached.address

  // Cap DNS resolution at 5 seconds to prevent Windows DNS stalls from blocking the entire request
  const dnsTimeout = AbortSignal.timeout(5000)
  for (const query of [
    async () => (await dns.promises.lookup(hostname, { family: 4 })).address,
    async () => (await dns.promises.resolve4(hostname))[0],
    async () =>
      await Promise.race([
        publicResolver.resolve4(hostname).then((ips) => ips[0]),
        delay(1500).then(() => undefined),
      ]),
  ]) {
    try {
      dnsTimeout.throwIfAborted()
      const address = await query()
      if (address) {
        dnsCache.set(hostname, { address, expiresAt: Date.now() + 60_000 })
        return address
      }
    } catch {
      // Fall through to next DNS resolver
    }
  }
  const error = Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
    code: 'ENOTFOUND',
    hostname,
  })
  throw error
}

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

function toHeaderRecord(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {}
  new Headers(headers).forEach((value, key) => {
    out[key] = value
  })
  return out
}

// Bun 1.4.x on Windows can stall or throw ENOTFOUND/EAI_AGAIN against Aliyun NLB CNAMEs;
// node:https with cached IPv4 + public DNS fallback avoids transient Windows lookup failures.
async function nodeHttpsFetch(url: URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method || 'GET').toUpperCase()
  const headers = toHeaderRecord(init?.headers)
  const rawBody = init?.body
  const payload =
    rawBody == null
      ? undefined
      : typeof rawBody === 'string'
        ? Buffer.from(rawBody)
        : rawBody instanceof Uint8Array
          ? Buffer.from(rawBody)
          : rawBody instanceof ArrayBuffer
            ? Buffer.from(new Uint8Array(rawBody))
            : Buffer.from(String(rawBody))
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === 'content-length') delete headers[key]
  }
  if (payload) headers['content-length'] = String(payload.byteLength)

  const address = await resolveIpv4(url.hostname)
  if (!Object.keys(headers).some((key) => key.toLowerCase() === 'host')) headers['host'] = url.host

  return await new Promise<Response>((resolve, reject) => {
    const req = https.request(
      url,
      {
        host: address,
        port: url.port ? Number(url.port) : 443,
        path: `${url.pathname}${url.search}`,
        servername: url.hostname,
        method,
        headers,
        signal: init?.signal || undefined,
      },
      (res) => {
        const responseHeaders = new Headers()
        for (const [key, value] of Object.entries(res.headers)) {
          if (Array.isArray(value)) for (const entry of value) responseHeaders.append(key, entry)
          else if (value !== undefined) responseHeaders.set(key, value)
        }
        const status = res.statusCode ?? 200
        const emptyBody = status === 204 || status === 205 || status === 304
        if (emptyBody) {
          res.resume()
          resolve(
            new Response(null, { status, statusText: res.statusMessage || '', headers: responseHeaders }),
          )
          return
        }
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            res.on('data', (chunk) => {
              controller.enqueue(new Uint8Array(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
            })
            res.on('end', () => controller.close())
            res.on('error', (error) => controller.error(error))
          },
          cancel() {
            req.destroy()
          },
        })
        resolve(
          new Response(stream, {
            status,
            statusText: res.statusMessage || '',
            headers: responseHeaders,
          }),
        )
      },
    )
    req.on('error', (error) => {
      dnsCache.delete(url.hostname)
      reject(error)
    })
    if (payload) req.write(payload)
    req.end()
  })
}

export function createQwenFetch(
  baseFetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = globalThis.fetch,
): (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  return async (input, init) => {
    const nextInit: RequestInit = init ? { ...init } : {}
    if ((nextInit.method || 'GET').toUpperCase() === 'POST' && typeof nextInit.body === 'string') {
      try {
        const body = JSON.parse(nextInit.body)
        if (
          body.model &&
          typeof body.model === 'string' &&
          body.model.includes('qwen')
        ) {
          // Thinking defaults off for latency; an explicit caller choice is preserved.
          body.enable_thinking ??= false
          nextInit.body = JSON.stringify(body)
          const headers = new Headers(nextInit.headers)
          headers.delete('content-length')
          nextInit.headers = headers
        }
      } catch {
        // Ignore non-JSON bodies
      }
    }
    const targetUrl =
      typeof input === 'string' ? new URL(input) : input instanceof URL ? input : new URL(input.url)

    if ((nextInit.method || 'GET').toUpperCase() === 'POST') {
      try {
        const body = JSON.parse(typeof nextInit.body === 'string' ? nextInit.body : '')
        console.log(
          '[qwen-fetch] REQUEST',
          JSON.stringify({
            method: nextInit.method,
            
            model: body.model,
            enable_thinking: body.enable_thinking,
            stream: body.stream,
            hasTools: !!body.tools,
            messages: body.messages?.length,
          }),
        )
      } catch {
        // Ignore non-JSON bodies
      }
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      nextInit.signal?.throwIfAborted()
      try {
        if (baseFetcher === globalThis.fetch && targetUrl.protocol === 'https:') {
          try {
            const response = await nodeHttpsFetch(targetUrl, nextInit)
            if (!response.ok) {
              const cloned = response.clone()
              const text = await cloned.text().catch(() => 'unable to read response body')
              console.log('[qwen-fetch] error response', response.status, response.statusText, targetUrl.toString(), text.slice(0, 2000))
            }
            return response
          } catch {
            // Fall back to global fetch when custom HTTPS/DNS fails (Windows DNS timeouts)
          }
        }
        const response = await baseFetcher(input, nextInit)
        if (!response.ok) {
          const cloned = response.clone()
          const text = await cloned.text().catch(() => 'unable to read response body')
          console.log('[qwen-fetch] error response', response.status, response.statusText, targetUrl.toString(), text.slice(0, 2000))
        }
        return response
      } catch (error) {
        if (attempt < 2 && !nextInit.signal?.aborted && dnsFailure(error)) {
          await delay(250 * 2 ** attempt, undefined, { signal: nextInit.signal || undefined })
          continue
        }
        throw error
      }
    }
    throw new Error('qwen-fetch: all fetch attempts exhausted')
  }
}

export const qwenFetch = createQwenFetch()
