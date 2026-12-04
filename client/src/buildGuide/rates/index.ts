import type { CountryCode, RateCard } from '../types'
import { ng } from './ng'
import { gh } from './gh'
import { ke } from './ke'
import { ci } from './ci'

export const bundledCards: RateCard[] = [ng, gh, ke, ci]

/** A blank card for a country we do not ship: the user fills every price. */
export function customCard(): RateCard {
  const blank = (record: Record<string, { label: string; unit: string }>) =>
    Object.fromEntries(Object.entries(record).map(([key, line]) => [key, { ...line, low: 0, high: 0 }]))
  return {
    id: 'custom',
    country: 'Custom (your prices)',
    currency: 'LOCAL',
    symbol: '',
    asOf: '',
    source: 'A blank card. Enter your own prices on the Rates tab before you trust any figure.',
    materials: blank(ng.materials),
    labour: blank(ng.labour),
    trades: blank(ng.trades),
  }
}

export function rateCard(country: CountryCode): RateCard {
  if (country === 'custom') return customCard()
  return bundledCards.find((card) => card.id === country) ?? customCard()
}
