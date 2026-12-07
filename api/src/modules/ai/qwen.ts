import { OpenAI } from 'openai'
import sharp from 'sharp'
import { setTimeout as delay } from 'node:timers/promises'
import type { PlanIntelligenceProvider, IntelligenceInput } from './provider'
import { ProviderFailure, classifyFailure } from './provider'
import { passInstructions } from './passes'
import { responseSchema } from './response-schema'
import { log } from '../../logging'
import { qwenFetch } from './qwen-fetch'
import { compactReconstructionSchema, expandReconstruction } from './compact-reconstruction'
import { normalizeArchitecturalWire, architecturalWireInstructions } from './architectural-wire'
import { normalizeQwenWire } from './qwen-normalize'
import { directInstructions } from './direct-instructions'
import { creativeInstructions } from './creative-instructions'
import { buildingInstructions } from './building-instructions'
import { planGeneration } from './generation'
import { validatedPlanResult } from './plan-result'
import { textInstructions } from './text-instructions'
import { planRequestContext } from './plan-input'
import { isMeasuredWall } from './measurement-reference'
import { vectorInstructions } from './vector-instructions'
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions'

export const promptVersion = 1

/** System prompt for Qwen 3.8 Max - demands realistic, compact, single-layer architecture */
export const systemPrompt = `${architecturalWireInstructions}
You interpret architectural floor plans as reviewable evidence. You are reconstructing a REAL BUILDING, not abstract geometry. Take your time and reason carefully through every wall, opening, and room boundary.

=== ABSOLUTE RULES (never violate) ===
1. ONE CENTERLINE PER WALL - A thick wall stroke represents ONE wall centreline with thickness, NEVER parallel duplicate walls. Never draw double walls. Never create two walls side-by-side for the same physical wall.
2. WALLS MEET AT CORNERS - Adjacent wall segments must share endpoints. No gaps, no overlaps, no floating endpoints where walls should connect. Close every room polygon.
3. FURNITURE IS NOT WALLS - Tables, chairs, beds, sofas, cabinets, appliances are FURNITURE. Never emit furniture geometry as walls. Furniture belongs in furniture entities only.
4. DOORS WHERE THEY SHOULD BE - Door leaves and swing arcs are OPENINGS. Place doors at actual door positions shown in the plan. Every entrance needs a door opening.
5. COMPACT BUILDINGS - Reconstruct only the actual house envelope including concave setbacks. Do not stretch rooms to fill page bounds. No empty corridors. No redundant rooms. The building footprint follows the actual house shape.
6. NO REDUNDANCY - Do not duplicate any element. Each wall, door, window, room appears exactly once.
7. REALISTIC HEIGHTS - Heights are metre estimates (typically 2.4-3.0m for residential). State inferred heights explicitly.
8. THICKNESS IS A FRACTION OF IMAGE WIDTH - wall thickness in normalized coordinates (0.01-0.15 typical), never absolute pixels.
9. normalized x/y coordinates, origin at top left of the complete upright image.
10. Output coordinatesVersion=1, coordinateSystem="normalized-image-top-left" and needsReview=true on every proposal.

=== GEOMETRY RULES ===
- Margin, title blocks, dimensions, symbols, parking and courtyards are NOT building walls
- A thick site perimeter surrounding setbacks, parking or planting is NOT an exterior house wall - keep it out of the building footprint
- Thin door leaves and swing arcs are OPENINGS - keep a wallId reference where supported
- Preserve angled walls, arcs, irregular rooms, courtyards, atria and radial geometry
- Many adjacent small rooms must retain separate thin partitions - never merge into one very thick stripe
- Resolve thickness from an actual wall band, not the width of an entire room block
- Use connected wall centrelines through opening gaps - door/window points run along that host wall
- Include all visible perimeter and interior walls
- White margins, room labels and dimension chains create NO structure

=== MATERIAL & STYLE ===
- Mark exterior/interior wallKind, door style/hinge/swing, windowType and sillMetres only when evidenced
- State inferred heights explicitly (typical residential: 2.4-2.8m)
- Do not propose furniture unless the requested pass includes it
- Never scatter roof sections
- Focus on residential buildings - typical houses with rooms, corridors, doors, windows

${buildingInstructions}`

export const enhancementPrompt = `Compare the image and OpenCV evidence with currentModel.
Return meaningful corrections and genuinely missing geometry. Existing walls/openings/rooms/columns must keep their targetId.
Never duplicate an existing element. Never change its material or user-confirmed fields casually.
Use dispositions to reject measured annotation, page borders, roof hatching or duplicate-edge evidence; do not simply retain every OpenCV line.
When an existing model entity is false geometry, reject its exact currentModel targetId with clear image evidence.
For wall updates use one straight segment or one semantic arc. Opening wallId can reference the existing canonical wall ID.
Keep doors/windows supported by visible leaf/swing/frame evidence. Do not invent openings or extra rooms to fill white margins.
Geometry confidence must follow evidence, and ambiguous corrections must remain reviewable.`

export const reconstructionPrompt = `Interpret the source directly. Server OpenCV measurements are precise geometric evidence, not semantic truth. Use them as the starting geometry instead of redrawing coarse boxes. Keep supported measured wall IDs and coordinates, classify cv_wall and cv_edge candidates with confirm/reject dispositions, and correct only demonstrable errors.
A basketball court outline, centreline and painted arcs are NOT walls. Repeated stair treads, seating and dimension grids are NOT wall bands. Reject those measurements with source evidence.
Many adjacent small rooms must retain separate thin partitions, never merge into one very thick stripe. Resolve thickness from an actual wall band, not the width of an entire room block.
For purpose=rebuild, construct a fresh coherent floor from the drawing, ignoring existing model geometry. Never output targetId or removal actions.
Read room labels, dimensions, wall bands, entrances, window frames, stairs and fixed fixtures. Do not turn furniture outlines into walls.
The building footprint follows the actual house envelope, including concave setbacks, not the page bounds or rectangular plot. Open parking and planted strips stay outdoors; do not generate enclosed rooms, floor slabs or roofs over them.
Use connected wall centrelines through opening gaps; door/window points run along that host wall. Include all visible perimeter and interior walls.
Mark exterior/interior wallKind, door style/hinge/swing, windowType and sillMetres only when evidenced; state inferred heights explicitly.
Detail crops use full-image coordinates. No mesh generation or generic building boxes.
Output ONLY valid JSON matching the schema.`

export const enhancementPromptEnhanced = `Compare the image and OpenCV evidence with currentModel.
Return meaningful corrections and genuinely missing geometry. Existing walls/openings/rooms/columns must keep their targetId.
Never duplicate an existing element. Never change its material or user-confirmed fields casually.
Use dispositions to reject measured annotation, page borders, roof hatching or duplicate-edge evidence; do not simply retain every OpenCV line.
When an existing model entity is false geometry, reject its exact currentModel targetId with clear image evidence.
For wall updates use one straight segment or one semantic arc. Opening wallId can reference the existing canonical wall ID.
Keep doors/windows supported by visible leaf/swing/frame evidence. Do not invent openings or extra rooms to fill white margins.
Geometry confidence must follow evidence, and ambiguous corrections must remain reviewable.`

async function toImageDataUrl(bytes: Uint8Array, mime: string): Promise<string> {
  if (mime.startsWith('image/')) {
    try {
      const img = sharp(bytes)
      const meta = await img.metadata()
      const maxDim = Math.max(meta.width || 0, meta.height || 0)
      // Always upscale blurry images to give Qwen maximum visual detail
      if (mime !== 'image/png' || maxDim > 2000) {
        const pipeline =
          maxDim > 2000
            ? img.resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
            : img.resize(maxDim * 2, maxDim * 2, { fit: 'inside', withoutEnlargement: true })
        const png = await pipeline.png().toBuffer()
        return `data:image/png;base64,${png.toString('base64')}`
      }
    } catch {
      // Fall back to original bytes
    }
  }
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
}

export class QwenProvider implements PlanIntelligenceProvider {
  private client: OpenAI

  constructor(key: string, baseURL?: string) {
    this.client = new OpenAI({
      apiKey: key,
      baseURL: baseURL || 'https://token-plan.maas.qwencloudapi.com/compatible-mode/v1',
      fetch: qwenFetch as any,
      timeout: 1800000, // 30 minutes for Qwen thinking mode on complex plans
    })
  }

  async interpret(input: IntelligenceInput, signal: AbortSignal) {
    const audit = input.pass.startsWith('native-measurement-audit'),
      pass = audit ? 'native-measurement-audit' : input.pass
    const regional = pass.startsWith('reconstruct-region-'),
      direct = pass === 'reconstruct-model' || regional,
      inventoryInstructions = input.sourceFeatureInventory?.length
        ? 'A sourceFeatureInventory is included in the request and was created before model generation. Use it as the authoritative source checklist: preserve each feature ID and do not silently omit, merge or invent features. For reconstruction, create corresponding geometry where supported; for final source interpretation, return every inventory ID and explicitly mark unsupported or unresolved items as missing/ambiguous with evidence.'
        : ''
    let rawResponse: string | undefined

    try {
      const messages: ChatCompletionMessageParam[] = await this.buildMessages(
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

      for (let attempt = 0; ; attempt++) {
        const startedAt = Date.now()
        try {
          const stream = await this.client.chat.completions.create(
            {
              model: input.model,
              messages,
              response_format: {
                type: 'json_schema',
                json_schema: { name: 'plan_intelligence', schema },
              } as any,
              temperature: 0,
              max_tokens: 32768,
              stream: true,
              stream_options: { include_usage: true },
            },
            { signal },
          )

          let text = ''
          let usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined
          for await (const chunk of stream) {
            const delta = chunk.choices?.[0]?.delta?.content
            if (delta) text += delta
            if (chunk.usage) usage = chunk.usage
          }
          rawResponse = text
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
          } catch {
            throw new ProviderFailure('AI_INVALID_JSON', false)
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
              log('ai.schema_mismatch', { pass, stage: 'expandReconstruction', schemaIssues })
              throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, schemaIssues)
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
          )
            throw new ProviderFailure('AI_SCHEMA_MISMATCH', false, undefined, [
              `${pass === 'source-feature-inventory' ? 'sourceFeatureInventory' : 'architecturalFeatures'}: required and empty results require an explicit warning`,
            ])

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
          const classified = classifyFailure(error)
          const rawMsg = error instanceof Error ? error.message : String(error)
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
    } catch (error) {
      if (error instanceof ProviderFailure && error.code === 'AI_SCHEMA_MISMATCH')
        console.log('[AI_SCHEMA_MISMATCH] raw Qwen response', {
          model: input.model,
          pass,
          issues: error.schemaIssues,
          response: rawResponse,
        })
      if (error instanceof TypeError)
        log('ai.client_failed', {
          errorName: error.name,
          errorMessage: error.message,
          errorCause: (error as any).cause ? String((error as any).cause) : undefined,
          frames: (error.stack || '')
            .split('\n')
            .filter((line) => /^\s+at\s/.test(line))
            .slice(0, 5)
            .map((line) => line.replace(/https?:\/\/\S+/g, '[remote]')),
        })
      throw classifyFailure(error)
    }
  }

  private async buildMessages(
    input: IntelligenceInput,
    direct: boolean,
    audit: boolean,
    regional: boolean,
    inventoryInstructions: string,
    pass: string,
  ) {
    const systemInstruction = `${systemPrompt}\n${input.sourceText ? textInstructions : ''}\n${input.engine === 'backend' ? reconstructionPrompt : enhancementPrompt}\n${input.vectorGeometry ? vectorInstructions : ''}\n${inventoryInstructions}\nPass: ${passInstructions[regional ? 'reconstruct-model' : pass.startsWith('detail-') ? 'detail' : pass] || pass}\n${direct ? directInstructions : ''}\n${input.designMode === 'creative' && ['global-understanding', 'reconstruct-model'].includes(pass) ? creativeInstructions : ''}\n${regional ? 'Read only the indicated region in detail. Classify every supplied regional measurement. Use the supplied global footprint and scale unchanged; output all coordinates in the complete image. Stairs require a footprint polygon of at least three points, not a direction line.' : ''}`

    const userParts: any[] = [
      {
        type: 'text',
        text: `Respond with a valid JSON object matching the schema. Use BOTH the floor plan image (every printed label, solid wall line, dashed porch/ceiling/overhang line, door swing, and window symbol) AND the structured sourceText/sourceMeasurements. In labelReadings, link each space label to its actual geometry candidate ID (e.g. room_*, bdy_*, stair_*), not sf_* inventory IDs. For area features (room, void, deck, patio, balcony, veranda, stair), sourceCoordinates must be a polygon of at least 4 corner points matching sourceBounds, never a single center point.\n${JSON.stringify(planRequestContext(input, direct, audit))}`,
      },
    ]

    // Always include the full-plan image so every label and line across the entire drawing is interpreted in context
    if (!input.crop) {
      userParts.push({
        type: 'image_url',
        image_url: { url: await toImageDataUrl(input.bytes, input.mime) },
      })
      if (
        !direct &&
        input.preprocessedImage &&
        pass !== 'source-architectural-interpretation' &&
        pass !== 'source-feature-inventory'
      ) {
        userParts.push({
          type: 'text',
          text: 'Detection-only preprocessed view of the same complete source image. Broad colored fills were removed; coordinates and dimensions are unchanged. Use this only to inspect linework and always verify interpretation against the original image.',
        })
        userParts.push({
          type: 'image_url',
          image_url: {
            url: await toImageDataUrl(input.preprocessedImage.bytes, input.preprocessedImage.mime),
          },
        })
      }
    }

    if (input.designReference) {
      userParts.push({
        type: 'text',
        text: 'Architectural design reference ONLY. Use its material palette, roof composition, massing and detailing for creative vision. This is not the floor plan: never measure source coordinates, rooms, walls or dimensions from this perspective image.',
      })
      userParts.push({
        type: 'image_url',
        image_url: {
          url: await toImageDataUrl(input.designReference.bytes, input.designReference.mime),
        },
      })
    }

    if (input.document) {
      userParts.push({
        type: 'text',
        text: `Original PDF document. Reconstruct selected page ${input.document.page} in the upright image coordinates; other pages supply architectural context only.`,
      })
      userParts.push({
        type: 'image_url',
        image_url: {
          url: `data:application/pdf;base64,${Buffer.from(input.document.bytes).toString('base64')}`,
        },
      })
    }

    if (!regional && input.details) {
      for (const detail of input.details) {
        userParts.push({
          type: 'text',
          text: `Native-pixel detail crop region ${JSON.stringify(detail.region)}. Read every room, opening and fixture in this region. Keep full-image normalized coordinates. This crop has not been resized.`,
        })
        userParts.push({
          type: 'image_url',
          image_url: { url: await toImageDataUrl(detail.bytes, detail.mime) },
        })
      }
    }

    if (input.crop) {
      userParts.push({
        type: 'text',
        text: 'Detail crop of the indicated region. Coordinates must still refer to the complete image, not this crop.',
      })
      userParts.push({
        type: 'image_url',
        image_url: {
          url: await toImageDataUrl(input.crop.bytes, input.crop.mime),
        },
      })
    }

    return [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: userParts },
    ] as ChatCompletionMessageParam[]
  }
}