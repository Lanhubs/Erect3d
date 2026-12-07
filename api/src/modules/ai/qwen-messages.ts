import type { IntelligenceInput } from './provider'
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions'
import {
  systemPrompt,
  enhancementPrompt,
  reconstructionPrompt,
} from './qwen-prompts'
import { passInstructions } from './passes'
import { directInstructions } from './direct-instructions'
import { creativeInstructions } from './creative-instructions'
import { vectorInstructions } from './vector-instructions'
import { textInstructions } from './text-instructions'
import { planRequestContext } from './plan-input'
import { toImageDataUrl } from './qwen-helpers'

export async function buildMessages(
  input: IntelligenceInput,
  direct: boolean,
  audit: boolean,
  regional: boolean,
  inventoryInstructions: string,
  pass: string,
): Promise<ChatCompletionMessageParam[]> {
  const engine = input.engine === 'backend' ? reconstructionPrompt : enhancementPrompt
  const systemInstruction = `${systemPrompt}\n${input.sourceText ? textInstructions : ''}\n${engine}\n${input.vectorGeometry ? vectorInstructions : ''}\n${inventoryInstructions}\nPass: ${passInstructions[regional ? 'reconstruct-model' : pass.startsWith('detail-') ? 'detail' : pass] || pass}\n${direct ? directInstructions : ''}\n${input.designMode === 'creative' && ['global-understanding', 'reconstruct-model'].includes(pass) ? creativeInstructions : ''}\n${regional ? 'Read only the indicated region in detail. Classify every supplied regional measurement. Use the supplied global footprint and scale unchanged; output all coordinates in the complete image. Stairs require a footprint polygon of at least three points, not a direction line.' : ''}`

  const userParts: any[] = [
    {
      type: 'text',
      text: `Respond with a valid JSON object matching the schema. Use BOTH the floor plan image (every printed label, solid wall line, dashed porch/ceiling/overhang line, door swing, and window symbol) AND the structured sourceText/sourceMeasurements. In labelReadings, link each space label to its actual geometry candidate ID (e.g. room_*, bdy_*, stair_*), not sf_* inventory IDs. For area features (room, void, deck, patio, balcony, veranda, stair), sourceCoordinates must be a polygon of at least 4 corner points matching sourceBounds, never a single center point.\n${JSON.stringify(planRequestContext(input, direct, audit))}`,
    },
  ]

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
      image_url: { url: await toImageDataUrl(input.crop.bytes, input.crop.mime) },
    })
  }

  return [
    { role: 'system', content: systemInstruction },
    { role: 'user', content: userParts },
  ] as ChatCompletionMessageParam[]
}
