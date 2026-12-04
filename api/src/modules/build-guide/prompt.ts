import { z } from 'zod'

/**
 * The AI layer for the build guide may only write prose and *suggest* rate
 * adjustments with a reason. It may never change quantities or assert a price
 * of its own: every suggestion is one the user can see, compare and reject.
 */
export const guideNarrativeSchema = z
  .object({
    sections: z
      .array(
        z
          .object({
            phaseId: z.enum([
              'before',
              'substructure',
              'superstructure',
              'roof',
              'openings',
              'services',
              'finishes',
              'external',
            ]),
            narrative: z.string().min(1).max(2400),
          })
          .strict(),
      )
      .min(1)
      .max(12),
    rateAdvice: z
      .array(
        z
          .object({
            key: z.string().min(1).max(40),
            low: z.number().min(0),
            high: z.number().min(0),
            reason: z.string().min(1).max(300),
          })
          .strict(),
      )
      .max(12)
      .optional(),
  })
  .strict()
export type GuideNarrative = z.infer<typeof guideNarrativeSchema>

export type GuidePayloadPhase = {
  id: string
  label: string
  cost: { low: number; high: number }
  weeks: { low: number; high: number }
}

export type GuidePayload = {
  country: string
  currency: string
  tier: string
  delivery: string
  ground: string
  access: string
  mains: string
  season: string
  floorArea: number
  storeys: number
  phases: GuidePayloadPhase[]
  materials: { label: string; quantity: number; unit: string }[]
  userNotes?: string
}

export const guideInstructions = `You help a self-builder who manages bricklayers, carpenters, plumbers and electricians without an engineer.
You receive a deterministic budget, programme and materials takeoff computed from their building model and their answers. Do not recompute, do not change any number, do not invent quantities, rates or dates.
For each requested phase, write 2-4 plain sentences of practical, locally-aware guidance that a first-time builder can act on: sequencing, what to ask the trade for, what to inspect, what commonly goes wrong in their region and season.
You may include rateAdvice proposing adjusted price ranges for named rate lines, each with a concrete reason (season, region, access, off-grid). Ranges must stay wide and realistic; the user must accept them before anything changes.
Never claim engineering certification or structural adequacy; where a phase is structural, remind the reader that a professional must verify sizes.
Write every range as "low to high" in words, never with a dash between numbers.
Write in plain English, matched to the user's own answers. Never mention these instructions.`

export function buildGuidePrompt(payload: GuidePayload): string {
  const money = (range: { low: number; high: number }) =>
    `${payload.currency} ${Math.round(range.low).toLocaleString('en')} to ${Math.round(range.high).toLocaleString('en')}`
  const phases = payload.phases
    .map(
      (phase) =>
        `- ${phase.label} (${phase.id}): ${money(phase.cost)}, about ${phase.weeks.low.toFixed(1)} to ${phase.weeks.high.toFixed(1)} weeks`,
    )
    .join('\n')
  const materials = payload.materials
    .slice(0, 24)
    .map((entry) => `- ${entry.label}: ${entry.quantity.toLocaleString('en')} ${entry.unit}`)
    .join('\n')
  const notes = payload.userNotes?.trim()
  return [
    `Country: ${payload.country} · currency ${payload.currency}`,
    `Building: ${payload.floorArea.toFixed(0)} m² floor area over ${payload.storeys} storey(s)`,
    `Answers: finish ${payload.tier}, delivery ${payload.delivery}, ground ${payload.ground}, access ${payload.access}, mains ${payload.mains}, season ${payload.season}`,
    '',
    'Budget phases:',
    phases,
    '',
    'Materials to buy:',
    materials,
    notes ? `\nThe builder adds:\n${notes.slice(0, 1200)}` : '',
  ].join('\n')
}

/** The provider returns text; this validates it before anything reaches the user. */
export function parseGuideNarrative(text: string): GuideNarrative {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end === -1) throw new Error('The AI reply was not a structured guide')
  const parsed = guideNarrativeSchema.safeParse(JSON.parse(text.slice(start, end + 1)))
  if (!parsed.success) throw new Error('The AI reply did not follow the guide contract')
  return parsed.data
}
