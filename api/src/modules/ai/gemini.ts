import { GoogleGenAI, MediaResolution } from '@google/genai'
import type { PlanIntelligenceProvider, IntelligenceInput, IntelligenceResult } from './provider'
import { ProviderFailure, classifyFailure } from './provider'
import type { EditingProvider, AgentReply, Content } from '../assistant/provider'
import type { GuideProvider, GuideReply } from '../build-guide/provider'
import { providerFetch } from './fetch'
import { compactReconstructionSchema, expandReconstruction } from './compact-reconstruction'
import { normalizeArchitecturalWire, architecturalWireInstructions } from './architectural-wire'
import { responseSchema } from './response-schema'
import { directInstructions } from './direct-instructions'
import { creativeInstructions } from './creative-instructions'
import { buildingInstructions } from './building-instructions'
import { planGeneration } from './generation'
import { validatedPlanResult } from './plan-result'
import { textInstructions } from './text-instructions'
import { planRequestContext } from './plan-input'
import { isMeasuredWall } from './measurement-reference'
import { vectorInstructions } from './vector-instructions'
import { passInstructions } from './passes'
import { readConfig } from '../../config/env'

export const promptVersion = 50

export const systemPrompt = `${architecturalWireInstructions}
You interpret architectural floor plans as reviewable evidence. Reconstruct a REAL BUILDING.

RULES:
• ONE CENTERLINE PER WALL - never duplicate walls
• WALLS MEET AT CORNERS - no gaps, no floating endpoints
• FURNITURE IS NOT WALLS - furniture stays as furniture entities
• DOORS WHERE THEY APPEAR - door leaves/swing arcs are OPENINGS
• COMPACT FOOTPRINT - actual house envelope including concave setbacks
• NO REDUNDANCY - each element appears exactly once
- REALISTIC HEIGHTS - 2.4-2.8m residential unless dimensioned otherwise
- THICKNESS is fraction of image width (0.01-0.1), never absolute pixels
- normalized x/y coordinates, origin top-left
- Output coordinatesVersion=1, coordinateSystem="normalized-image-top-left" and needsReview=true on every proposal
- COORDINATE FORMAT: Every point must be a pair [x, y] with exactly two numbers. Never output [0.56] or any single-number array. If only one coordinate is known, derive the other from neighboring geometry or omit the point.

- Margin, title blocks, dimensions, parking and courtyards are NOT building walls
- Thin door leaves and swing arcs are OPENINGS - keep wallId reference
- Preserve angled walls, arcs, irregular rooms, courtyards
- Many adjacent small rooms must retain separate thin partitions
- Use connected wall centrelines through opening gaps
- Include all visible perimeter and interior walls
- White margins, room labels and dimension chains create NO structure

- Mark exterior/interior wallKind, door style/hinge/swing, windowType and sillMetres only when evidenced
- State inferred heights explicitly (typical residential: 2.4-2.8m)
- Do not propose furniture unless the requested pass includes it

${buildingInstructions}`

export const enhancementPrompt = `Compare the image and OpenCV evidence with currentModel.
Return meaningful corrections and genuinely missing geometry. Existing walls/openings/rooms/columns must keep their targetId.
Never duplicate an existing element. Never change its material or user-confirmed fields casually.
Propose a changed confirmed field only with clear source evidence and mark the uncertainty; acceptance requires separate permission.
Use dispositions to reject measured annotation, page borders, roof hatching or duplicate-edge evidence; do not simply retain every OpenCV line.
When an existing model entity is false geometry, reject its exact currentModel targetId with clear image evidence. This becomes an optional removal for explicit review; never reject a legitimate entity merely because it is unannotated or overlaps a proposed replacement.
For wall updates use one straight segment or one semantic arc. Opening wallId can reference the existing canonical wall ID.
Keep doors/windows supported by visible leaf/swing/frame evidence. Do not invent openings or extra rooms to fill white margins.
Geometry confidence must follow evidence, and ambiguous corrections must remain reviewable.`

export const reconstructionPrompt = `Interpret the source directly. Server OpenCV measurements are precise geometric evidence, not semantic truth. Use them as the starting geometry instead of redrawing coarse boxes. Keep supported measured wall IDs and coordinates, classify cv_wall and cv_edge candidates with confirm/reject dispositions, and correct only demonstrable errors.
A basketball court outline, centreline and painted arcs are NOT walls. Repeated stair treads, seating and dimension grids are NOT wall bands. Reject those measurements with source evidence.
Many adjacent small rooms must retain separate thin partitions, never merge into one very thick stripe. Resolve thickness from an actual wall band, not the width of an entire room block.
For purpose=rebuild, construct a fresh coherent floor from the drawing, ignoring existing model geometry. Never output targetId or removal actions.
For enhance, preserve existing IDs and confirmed design choices and propose only evidence-supported corrections.
Read room labels, dimensions, wall bands, entrances, window frames, stairs and fixed fixtures. Do not turn furniture outlines into walls.
The building footprint follows the actual house envelope, including concave setbacks, not the page bounds or rectangular plot. Open parking and planted strips stay outdoors; do not generate enclosed rooms, floor slabs or roofs over them.
Overall plot dimensions may calibrate the drawing using their actual endpoints, but do not use plot width/length as house dimensions. Cross-check that scale against readable room dimensions, noting inconsistent annotations rather than stretching rooms to fit them.
Use connected wall centrelines through opening gaps; door/window points run along that host wall. Include all visible perimeter and interior walls.
Mark exterior/interior wallKind, door style/hinge/swing, windowType and sillMetres only when evidenced; state inferred heights explicitly.
The upright image defines geometry coordinates. When a PDF is included, study its dimensions, sections and schedules, but output geometry ONLY for the selected page and requested region, never superimpose other floors. A sheet may show several separate floor plans or only a cover, elevation or detail. Reconstruct only the selected floor drawing; if the requested region does not identify one unique plan, report that ambiguity instead of joining separate drawings or fabricating a building from a title page. Infer repeated floors only from matching layouts and explicit level evidence, never a filename or generic tower convention.
Detail crops use full-image coordinates. No mesh generation or generic building boxes.`

export class GeminiProvider implements PlanIntelligenceProvider, EditingProvider, GuideProvider {
  private client: GoogleGenAI
  constructor(key?: string) {
    const config = readConfig()
    this.client = new GoogleGenAI({
      apiKey: key || config.GEMINI_API_KEY,
      httpOptions: { fetch: providerFetch },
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
    try {
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        { text: JSON.stringify(planRequestContext(input, direct, audit)) },
      ]

      // In direct/rebuild mode, OpenCV has already measured the plan precisely.
      // Send ONLY structured measurements (no image) for faster, cheaper processing.
      // In enhancement/hybrid mode, send the image for visual verification.
      if (!direct) {
        parts.push(
          { inlineData: { mimeType: input.mime, data: Buffer.from(input.bytes).toString('base64') } },
        )
        if (
          input.preprocessedImage &&
          pass !== 'source-architectural-interpretation' &&
          pass !== 'source-feature-inventory'
        ) {
          parts.push(
            {
              text: 'Detection-only preprocessed view of the same complete source image. Broad colored fills were removed; coordinates and dimensions are unchanged. Use this only to inspect linework and always verify interpretation against the original image.',
            },
            {
              inlineData: {
                mimeType: input.preprocessedImage.mime,
                data: Buffer.from(input.preprocessedImage.bytes).toString('base64'),
              },
            },
          )
        }
      }

      if (input.designReference) {
        parts.push(
          {
            text: 'Architectural design reference ONLY. Use its material palette, roof composition, massing and detailing for creative vision. This is not the floor plan: never measure source coordinates, rooms, walls or dimensions from this perspective image.',
          },
          {
            inlineData: {
              mimeType: input.designReference.mime,
              data: Buffer.from(input.designReference.bytes).toString('base64'),
            },
          },
        )
      }

      if (input.document) {
        parts.push(
          {
            text: `Original PDF document. Reconstruct selected page ${input.document.page} in the upright image coordinates; other pages supply architectural context only.`,
          },
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: Buffer.from(input.document.bytes).toString('base64'),
            },
          },
        )
      }

      if (!regional && input.details) {
        for (const detail of input.details) {
          parts.push(
            {
              text: `Native-pixel detail crop region ${JSON.stringify(detail.region)}. Read every room, opening and fixture in this region. Keep full-image normalized coordinates. This crop has not been resized.`,
            },
            { inlineData: { mimeType: detail.mime, data: Buffer.from(detail.bytes).toString('base64') } },
          )
        }
      }

      if (input.crop) {
        parts.push(
          {
            text: 'Detail crop of the indicated region. Coordinates must still refer to the complete image, not this crop.',
          },
          {
            inlineData: {
              mimeType: input.crop.mime,
              data: Buffer.from(input.crop.bytes).toString('base64'),
            },
          },
        )
      }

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

      const genConfig = planGeneration(input.model, pass)

      const response = await this.client.models.generateContent({
        model: input.model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: `${systemPrompt}\n${input.sourceText ? textInstructions : ''}\n${input.engine === 'backend' ? reconstructionPrompt : enhancementPrompt}\n${input.vectorGeometry ? vectorInstructions : ''}\n${inventoryInstructions}\nPass: ${passInstructions[regional ? 'reconstruct-model' : pass.startsWith('detail-') ? 'detail' : pass] || pass}\n${direct ? directInstructions : ''}\n${input.designMode === 'creative' && ['global-understanding', 'reconstruct-model'].includes(pass) ? creativeInstructions : ''}\n${regional ? 'Read only the indicated region in detail. Classify every supplied regional measurement. Use the supplied global footprint and scale unchanged; output all coordinates in the complete image. Stairs require a footprint polygon of at least three points, not a direction line.' : ''}`,
          responseMimeType: 'application/json',
          responseJsonSchema: schema,
          abortSignal: signal,
          mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
          ...genConfig,
          ...(input.enable_thinking === true
            ? { thinkingConfig: { thinkingBudget: -1 } }
            : { thinkingConfig: { thinkingBudget: 0 } }),
        },
      })

      if (!response.text) throw new ProviderFailure('AI_REFUSED', false)

      let value: unknown
      try {
        value = normalizeArchitecturalWire(JSON.parse(response.text))
      } catch {
        throw new ProviderFailure('AI_INVALID_JSON', false)
      }

      if (direct) {
        try {
          value = expandReconstruction(value, input.candidates)
        } catch (error: any) {
          throw new ProviderFailure(
            'AI_SCHEMA_MISMATCH',
            false,
            undefined,
            error.issues?.slice(0, 20).map((issue: any) => `${issue.path.join('.')}: ${issue.code}`) || [
              String(error.message).slice(0, 200),
            ],
          )
        }
      }

      const needsInventory = ['source-feature-inventory', 'source-architectural-interpretation'].includes(pass)
      const output = value && typeof value === 'object' ? (value as Record<string, unknown>) : {},
        inventory =
          output[pass === 'source-feature-inventory' ? 'sourceFeatureInventory' : 'architecturalFeatures'],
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
          promptTokens: response.usageMetadata?.promptTokenCount,
          outputTokens: response.usageMetadata?.candidatesTokenCount,
          totalTokens: response.usageMetadata?.totalTokenCount,
        },
      }
    } catch (error) {
      throw classifyFailure(error)
    }
  }

  async next(model: string, history: Content[], tools: any[], signal: AbortSignal): Promise<AgentReply> {
    try {
      const response = await this.client.models.generateContent({
        model,
        contents: this.toGeminiContents(history),
        config: {
          systemInstruction: `You are the Erect3D design assistant. Help edit the existing semantic building, never invent a successful action. Work only inside the supplied scope. All model coordinates and distances are metres; angles are degrees except architectural systems whose schema documents radians. Use edit_model to prepare edits on a working copy, then validate_model. Nothing is committed until the user applies the preview. You have at most THREE model responses and TWELVE tool calls. Batch independent inspection and schema calls in the FIRST response, prepare edits in the SECOND, use the THIRD only to finish or correct validation. Respond plainly and briefly. Do not expose internal entity IDs, enum keys, tool arguments, JSON or private thought processes to the user.`,
          tools: tools.map((t) => ({
            functionDeclarations: [
              {
                name: t.function?.name || t.name || '',
                description: t.function?.description || '',
                parameters: t.function?.parameters || { type: 'object', properties: {} },
              },
            ],
          })),
          toolConfig: { functionCallingConfig: { mode: 'AUTO' as any } },
          ...planGeneration(model, 'assistant'),
          abortSignal: signal,
        },
      })

      const text = response.text || ''
      const fc = response.functionCalls?.[0]

      if (!text && !fc) throw new ProviderFailure('AI_RESPONSE_EMPTY', false)

      const toolCalls = fc
        ? [
            {
              id: `call_0`,
              type: 'function' as const,
              function: { name: fc.name, arguments: JSON.stringify(fc.args ?? {}) },
            },
          ]
        : []

      const assistantMessage = {
        role: 'assistant' as const,
        content: text,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      }

      return {
        content: this.fromGeminiMessage(assistantMessage),
        text,
        usage: {
          promptTokens: response.usageMetadata?.promptTokenCount,
          outputTokens: response.usageMetadata?.candidatesTokenCount,
          totalTokens: response.usageMetadata?.totalTokenCount,
        },
      } as AgentReply
    } catch (error) {
      throw classifyFailure(error)
    }
  }

  async narrate(model: string, payload: any, signal: AbortSignal): Promise<GuideReply> {
    try {
      const { guideInstructions, buildGuidePrompt } = await import('../build-guide/prompt')
      const response = await this.client.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: buildGuidePrompt(payload) }] }],
        config: {
          ...planGeneration(model, 'guide'),
          systemInstruction: guideInstructions,
          temperature: 0.4,
          maxOutputTokens: 8192,
          abortSignal: signal,
        },
      })

      const text = response.text || ''
      return { text, usage: { promptTokens: response.usageMetadata?.promptTokenCount, outputTokens: response.usageMetadata?.candidatesTokenCount, totalTokens: response.usageMetadata?.totalTokenCount } }
    } catch (error) {
      throw classifyFailure(error)
    }
  }

  private toGeminiContents(history: Content[]) {
    const contents: any[] = []
    for (const item of history) {
      const parts: any[] = []
      if (item.parts) {
        for (const p of item.parts) {
          if (typeof p.text === 'string') parts.push({ text: p.text })
          else if (p.functionCall) {
            parts.push({ functionCall: { name: p.functionCall.name, args: p.functionCall.args ?? {} } })
          } else if (p.functionResponse) {
            parts.push({ functionResponse: { name: p.functionResponse.name, response: p.functionResponse.response ?? {} } })
          } else if (p.inlineData?.data && p.inlineData?.mimeType) {
            parts.push({ inlineData: { mimeType: p.inlineData.mimeType, data: p.inlineData.data } })
          }
        }
      }
      if (parts.length) {
        contents.push({ role: item.role === 'model' ? 'model' : 'user', parts })
      }
    }
    return contents
  }

  private fromGeminiMessage(message: any): Content {
    const parts: NonNullable<Content['parts']> = []
    if (message?.text) parts.push({ text: message.text })
    for (const fc of message?.functionCalls || []) {
      parts.push({
        functionCall: { id: fc.id || `call_0`, name: fc.name, args: fc.args ?? {} },
      })
    }
    return { role: 'model', parts }
  }
}
