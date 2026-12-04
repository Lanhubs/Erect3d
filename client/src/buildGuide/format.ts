import type { RateRange } from './types'

const group = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })

export const money = (symbol: string, value: number) => `${symbol}${group.format(Math.round(value))}`

/** Ranges read as "low to high". A dash here looks like a minus sign to a user. */
export const moneyRange = (symbol: string, range: RateRange) =>
  `${money(symbol, range.low)} to ${money(symbol, range.high)}`

export const quantity = (value: number, unit: string) => {
  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toLocaleString('en', { maximumFractionDigits: decimals })} ${unit}`
}

/** Costs never invert: keep the low end the low end after every multiplier. */
export const scaleRange = (range: RateRange, factor: number): RateRange => {
  const low = range.low * factor
  const high = range.high * factor
  return { low: Math.min(low, high), high: Math.max(low, high) }
}

export const addRanges = (...ranges: RateRange[]): RateRange => ({
  low: ranges.reduce((sum, range) => sum + range.low, 0),
  high: ranges.reduce((sum, range) => sum + range.high, 0),
})

export const perUnit = (range: RateRange, quantity: number): RateRange => {
  if (!(quantity > 0)) return { low: 0, high: 0 }
  return { low: range.low / quantity, high: range.high / quantity }
}

export const weeks = (value: number) => {
  const rounded = Math.max(0.5, Math.round(value * 2) / 2)
  return `${rounded.toLocaleString('en')} week${rounded === 1 ? '' : 's'}`
}

export const weeksRange = (range: RateRange) => `${weeks(range.low)} to ${weeks(range.high)}`
