import type { BuildPlan, RateCard } from './types'

/** A price range the AI suggests for one named rate line, with its reason. */
export type RateAdvice = {
  key: string
  low: number
  high: number
  reason: string
}

/** Every line a suggestion may name: the card's materials, labour and trade rates. */
export const knownRateKeys = (card: RateCard): string[] => [
  ...Object.keys(card.materials),
  ...Object.keys(card.labour),
  ...Object.keys(card.trades),
]

/** A suggestion for a line the card does not have is ignored, not guessed at. */
export const isKnownRate = (card: RateCard, key: string): boolean => knownRateKeys(card).includes(key)

/**
 * What accepting a suggestion does: it writes the user's own price, exactly like
 * a number typed into the rates tab. Nothing else in the plan changes.
 */
export function applyAdvice(plan: BuildPlan, advice: RateAdvice, card: RateCard): BuildPlan {
  if (!isKnownRate(card, advice.key)) return plan
  const low = Number.isFinite(advice.low) ? Math.max(0, advice.low) : 0
  const high = Number.isFinite(advice.high) ? Math.max(0, advice.high) : 0
  return {
    ...plan,
    overrides: {
      ...(plan.overrides ?? {}),
      [advice.key]: { low: Math.min(low, high), high: Math.max(low, high) },
    },
  }
}
