import { OpenAI } from 'openai'
import { setTimeout as delay } from 'node:timers/promises'
import type { PlanIntelligenceProvider, IntelligenceInput, IntelligenceResult } from './provider'
import { ProviderFailure, classifyFailure } from './provider'
import type { EditingProvider, AgentReply, Content } from '../assistant/provider'
import type { GuideProvider, GuideReply } from '../build-guide/provider'
import { qwenFetch } from './qwen-fetch'
import { compactReconstructionSchema, expandReconstruction } from './compact-reconstruction'
import { normalizeArchitecturalWire } from './architectural-wire'
import { normalizeQwenWire } from './qwen-normalize'
import { responseSchema } from './response-schema'
import { validatedPlanResult } from './plan-result'
import { isMeasuredWall } from './measurement-reference'
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions'
import { readConfig } from '../../config/env'
import { buildMessages } from './qwen-messages'
import { handleNext } from './qwen-edit'
import { handleNarrate } from './qwen-guide'
export { promptVersion } from './qwen-prompts'
export { assistantModel } from '../../config/ai'

const config = readConfig()

export class QwenProvider implements PlanIntelligenceProvider, EditingProvider, GuideProvider {
  private client: OpenAI
  private readonly kimi: boolean
  constructor(key?: string, baseURLOrTransport?: string | ((...args: any[]) => Promise<Response>)) {
    const customFetch =
      typeof baseURLOrTransport === 'function' ? baseURLOrTransport : qwenFetch
    // Kimi is used only when the deployment selects it explicitly or a caller
    // targets a Kimi transport. A Moonshot key alone must not switch providers.
    this.kimi =
      (typeof baseURLOrTransport === 'string' && /moonshot|nvidia/i.test(baseURLOrTransport)) ||
      (!key && !baseURLOrTransport && config.AI_PROVIDER === 'kimi')
    const baseURL =
      typeof baseURLOrTransport === 'string' && baseURLOrTransport
        ? baseURLOrTransport
        : this.kimi
          ? config.KIMI_BASE_URL
          : config.DASHSCOPE_BASE_URL
    this.client = new OpenAI({
      apiKey: key || (this.kimi ? config.MOONSHOT_API_KEY : config.DASHSCOPE_API_KEY),
      baseURL,
      fetch: customFetch as any,
      timeout: 1800000,
      maxRetries: 0, // Retries are explicit and bounded by each provider workflow.
    })
  }

  async interpret(input: IntelligenceInput, signal: AbortSignal): Promise<IntelligenceResult> {
    const audit = input.pass.startsWith('native-measurement-audit'),
      pass = audit ? 'native-measurement-audit' : input.pass
    const regional = pass.startsWith('reconstruct-region-'),
      direct = pass === 'reconstruct-model' || regional,
      inventoryInstructions = input.sourceFeatureInventory?.length
        ? 'A sourceFeatureInventory is included in the request and was created before model generation. Use it as the authoritative source checklist: preserve each feature ID and do not silently omit, merge or invent features. For reconstruction, create corresponding geometry where supported; for final source interpretation, return every inventory ID and explicitly mark unsupported or unresolved items as missing/ambiguous with evidence.'
        : ''
    let rawResponse: string | undefined

    try {
      const messages: ChatCompletionMessageParam[] = await buildMessages(
        input,
        direct,
        audit,
        regional,
        inventoryInstructions,
        pass,
      )

      const schema = direct
        ? compactReconstructionSchema(
            input.candidates.filter(isMeasuredWall).length,
            Boolean(input.sourceText?.items.length),
          )
        : responseSchema(
            pass,
            audit
              ? input.candidates
                  .filter((item) => item.id.startsWith('cv_edge_') && item.confidence < 0.5)
                  .map((item) => item.id)
              : undefined,
            Boolean(input.sourceText?.items.length),
          )

      for (let attempt = 0; attempt < 2; attempt++) {
        const startedAt = Date.now()
        try {
          const request = {
            model: input.model,
            messages,
            response_format: {
              type: 'json_schema',
              json_schema: { name: 'plan_intelligence', schema },
            },
            temperature: 0,
            stream: false,
            ...(this.kimi
              ? {
                  max_completion_tokens: 32768,
                  reasoning_effort: config.KIMI_REASONING_EFFORT,
                  stream_options: { include_usage: true },
                }
              : {
                  max_tokens: 32768,
                  enable_thinking: input.enable_thinking ?? false,
                  vl_high_resolution_images: true,
                }),
          } as any
          const response = (await this.client.chat.completions.create(request, {
            signal,
          })) as any

          const choice = response.choices?.[0]
          const text = choice?.message?.content || ''
          const usage = response.usage
          const finishReason = choice?.finish_reason
          rawResponse = text
          if (finishReason === 'length')
            throw new ProviderFailure('AI_RESPONSE_LIMIT', false)
          console.log('[qwen] RAW RESPONSE', pass, text)
          if (!text) throw new ProviderFailure('AI_REFUSED', false)

          let value: unknown
          try {
            const parsedJson = normalizeArchitecturalWire(JSON.parse(text)) as Record<string, any>
            const sourceIds = new Set<string>([
              ...input.candidates.map((c) => c.id),
              ...(input.sourceText?.items.map((item) => item.id) || []),
            ])
            const candidateKinds = new Map<string, string>()
            for (const c of [...input.candidates, ...(input.currentModel || [])])
              candidateKinds.set(c.id, c.kind)
            if (Array.isArray(parsedJson?.candidates)) {
              for (const c of parsedJson.candidates) {
                if (c?.id && c?.kind) candidateKinds.set(c.id, c.kind)
              }
            }
            const systems = new Map<string, { kind: string; profile?: string; boundaryId?: string }>()
            for (const s of input.architecturalRequirements?.systems || []) {
              systems.set(s.id, {
                kind: s.kind,
                profile: 'profile' in s ? s.profile : undefined,
                boundaryId: 'boundaryId' in s ? s.boundaryId : undefined,
              })
            }
            if (Array.isArray(parsedJson?.architecturalRequirements?.systems)) {
              for (const s of parsedJson.architecturalRequirements.systems) {
                if (s?.id && s?.kind)
                  systems.set(s.id, { kind: s.kind, profile: s.profile, boundaryId: s.boundaryId })
              }
            }
            value = normalizeQwenWire(parsedJson, {
              sourceIds,
              candidateKinds,
              systems,
              inventory: input.sourceFeatureInventory as Array<Record<string, any>> | undefined,
            })
          } catch (error) {
            if (error instanceof SyntaxError) throw new ProviderFailure('AI_INVALID_JSON', false)
            throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, [
              error instanceof Error ? error.message.slice(0, 500) : 'Response normalization failed',
            ])
          }

          if (direct) {
            try {
              value = expandReconstruction(value, input.candidates)
            } catch (error: any) {
              const schemaIssues = error.issues
                ?.slice(0, 20)
                .map((issue: any) => `${issue.path.join('.')}: ${issue.code}`) || [
                String(error.message).slice(0, 200),
              ]
              console.log('[qwen] expandReconstruction coercion fallback', {
                pass,
                schemaIssues: schemaIssues.slice(0, 10),
              })
              // Keep whatever value we already have. validatedPlanResult salvages
              // valid entities and returns a reviewable degraded proposal.
            }
          }

          const needsInventory = ['source-feature-inventory', 'source-architectural-interpretation'].includes(
            pass,
          )
          const output = value && typeof value === 'object' ? (value as Record<string, unknown>) : {},
            inventory =
              output[
                pass === 'source-feature-inventory' ? 'sourceFeatureInventory' : 'architecturalFeatures'
              ],
            warnings = output.warnings

          if (
            needsInventory &&
            (!Array.isArray(inventory) ||
              (!inventory.length && (!Array.isArray(warnings) || !warnings.length)))
          ) {
            console.log(
              '[qwen] inventory warning',
              `${pass === 'source-feature-inventory' ? 'sourceFeatureInventory' : 'architecturalFeatures'}: empty results with no warning — continuing with degraded proposal`,
            )
          }

          const proposal = validatedPlanResult(value, input.width, input.height, {
            candidates: input.candidates,
            architecturalRequirements: input.architecturalRequirements,
            sourceText: input.sourceText,
            proposedCandidates: [...input.candidates, ...(input.currentModel || [])],
            sourceFeatureInventory: input.sourceFeatureInventory,
          })

          return {
            proposal,
            usage: {
              promptTokens: usage?.prompt_tokens,
              outputTokens: usage?.completion_tokens,
              totalTokens: usage?.total_tokens,
            },
          }
        } catch (error) {
          const err = error as any
          const classified = classifyFailure(error)
          const rawMsg = error instanceof Error ? error.message : String(error)
          const errBody = err.error ?? rawResponse ?? err.message ?? 'no response body'
          console.log('[qwen] ERROR', classified.code, rawMsg, 'rawResponse:', errBody)
          if (classified.code === 'AI_REQUEST_REJECTED' || classified.code === 'AI_SCHEMA_REJECTED') {
            console.log('[qwen.provider] request rejected', classified.code, rawMsg)
          }
          if (
            attempt === 0 &&
            !signal.aborted &&
            (classified.code === 'AI_TIMEOUT' ||
              classified.code === 'AI_NETWORK' ||
              /timed\s*out/i.test(rawMsg)) &&
            Date.now() - startedAt < 30_000
          ) {
            await delay(500, undefined, { signal })
            continue
          }
          throw error
        }
      }
      throw new ProviderFailure('AI_REFUSED', false)
    } catch (error) {
      const err = error as any
      const errBody = err.error ?? rawResponse ?? (error instanceof Error ? error.message : 'no response body')
      console.log('[qwen] OUTER ERROR', error instanceof Error ? error.message : String(error), 'rawResponse:', errBody)
      throw classifyFailure(error)
    }
  }

  async next(model: string, history: Content[], tools: any[], signal: AbortSignal): Promise<AgentReply> {
    return handleNext(this.client, model, history, tools, signal, this.kimi)
  }

  async narrate(model: string, payload: any, signal: AbortSignal): Promise<GuideReply> {
    return handleNarrate(this.client, model, payload, signal)
  }
}
