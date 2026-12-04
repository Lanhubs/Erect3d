import type { RateCard, RateOverrides } from '../types'

const apply = <T extends { label: string; unit: string; low: number; high: number; note?: string }>(
  record: Record<string, T>,
  overrides: RateOverrides,
): Record<string, T> => {
  const next: Record<string, T> = {}
  for (const [key, line] of Object.entries(record)) {
    const override = overrides[key]
    next[key] =
      override && Number.isFinite(override.low) && Number.isFinite(override.high)
        ? {
            ...line,
            low: Math.min(override.low, override.high),
            high: Math.max(override.low, override.high),
            note: 'Your price',
          }
        : line
  }
  return next
}

/** User prices win over bundled baselines, but the card identity stays visible. */
export function applyOverrides(card: RateCard, overrides?: RateOverrides): RateCard {
  if (!overrides) return card
  return {
    ...card,
    source: `${card.source} Some lines carry your own prices.`,
    materials: apply(card.materials, overrides),
    labour: apply(card.labour, overrides),
    trades: apply(card.trades, overrides),
  }
}

export const overriddenKeys = (card: RateCard): string[] =>
  [...Object.entries(card.materials), ...Object.entries(card.labour), ...Object.entries(card.trades)]
    .filter(([, line]) => line.note === 'Your price')
    .map(([key]) => key)
