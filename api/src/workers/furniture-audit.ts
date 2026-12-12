import type { Candidate, Intelligence } from '../contracts/analysis'
import type { IntelligenceInput } from '../modules/ai/provider'

export type AuditedFurniture = {
  type: string
  points: Array<{ x: number; y: number }>
  confidence?: number
}

/**
 * Runs a focused provider pass that inventories every furniture item drawn on the
 * source plan. This is separate from the big reconstruction prompt, which tends to
 * drop chairs, so dining chairs, kitchen counters and bathroom fixtures survive as
 * explicit, reviewable candidates instead of being silently dropped.
 */
export async function auditSourceFurniture(
  provider: { interpret(input: IntelligenceInput, signal: AbortSignal): Promise<{ proposal: Intelligence; usage?: Record<string, number | undefined> }> },
  bytes: Uint8Array,
  mime: string,
  width: number,
  height: number,
  signal: AbortSignal,
  model: string,
  calibration?: { metresPerPixel: number },
): Promise<{ candidates: Candidate[]; usage?: Record<string, number | undefined> }> {
  const prompt = `Read this floor plan and inventory EVERY piece of furniture and fixed fixture drawn in it. Return JSON only, no markdown:

{"furniture":[{"type":"bed"|"bedside-table"|"sofa"|"armchair"|"coffee-table"|"television-unit"|"dining-table"|"dining-chair"|"wardrobe"|"kitchen-cabinet"|"kitchen-island"|"refrigerator"|"cooker"|"sink"|"washing-machine"|"toilet"|"bathroom-sink"|"bathtub"|"shower"|"desk"|"office-chair"|"storage-cabinet"|"unknown","points":[[x,y],[x,y],[x,y],[x,y]]}]}

Coordinates are normalized 0-1 over the FULL image, origin top-left. Points are the four footprint corners in image order. Include every separate chair around a dining table, every kitchen counter run as kitchen-cabinet, every bathroom fixture, bed, sofa, table and TV unit. Do not include walls, doors, windows, stairs, columns, plants, text or dimension lines. Do not merge chairs into the table.`

  const input: IntelligenceInput = {
    bytes,
    mime,
    width,
    height,
    candidates: [],
    pass: 'source-furniture-audit',
    model,
    calibration,
    details: [
      { bytes, mime, region: { x: 0, y: 0, width: 1, height: 1 } },
    ],
    enable_thinking: false,
  }

  const response = await provider.interpret(input, signal)
  const proposal = response.proposal
  const candidates: Candidate[] = (proposal.candidates || [])
    .filter((item) => item.kind === 'furniture')
    .map((item) => ({
      ...item,
      id: item.id || `src_furn_${Math.random().toString(36).slice(2, 10)}`,
      origin: 'detected',
      kind: 'furniture',
      confidence: Math.min(item.confidence || 0.5, 0.85),
      needsReview: true,
      evidence: item.evidence || 'Source furniture detected by a focused audit pass; review placement against the room polygons.',
      uncertainties: [
        ...(item.uncertainties || []),
        'Source detection; confirm containment in a derived room before applying.',
      ].slice(0, 20),
    }))

  return { candidates, usage: response.usage }
}
