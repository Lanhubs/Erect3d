import type { BuildPlan, CountryCode } from '../buildGuide/types'

export const COUNTRIES: { id: CountryCode; label: string }[] = [
  { id: 'NG', label: 'Nigeria' },
  { id: 'GH', label: 'Ghana' },
  { id: 'KE', label: 'Kenya' },
  { id: 'CI', label: 'Côte d’Ivoire' },
  { id: 'custom', label: 'Other — my own prices' },
]

export const GROUNDS = [
  { id: 'flat', label: 'Flat, firm ground' },
  { id: 'slope', label: 'Gentle slope' },
  { id: 'rocky', label: 'Rocky or very hard ground' },
  { id: 'unknown', label: 'Not sure yet' },
] as const

export const ACCESSES = [
  { id: 'good', label: 'Good — a truck reaches the plot' },
  { id: 'poor', label: 'Poor — narrow track or no road' },
] as const

export const MAINS = [
  { id: 'connected', label: 'Mains electricity and water nearby' },
  { id: 'none', label: 'Off grid — need tank, generator, septic' },
  { id: 'unknown', label: 'Not sure yet' },
] as const

export const TIERS = [
  { id: 'basic', label: 'Basic — simple finishes, lowest cost' },
  { id: 'standard', label: 'Standard — ordinary estate quality' },
  { id: 'premium', label: 'Premium — high-spec finishes' },
] as const

export const DELIVERIES = [
  { id: 'owner', label: 'I manage the trades myself' },
  { id: 'mixed', label: 'I manage, with a foreman to help' },
  { id: 'contractor', label: 'A contractor runs the whole site' },
] as const

export const SEASONS = [
  { id: 'dry', label: 'Work can run in the dry season' },
  { id: 'wet', label: 'Work will run into the rainy season' },
  { id: 'unknown', label: 'Not sure yet' },
] as const

export function defaultBuildPlan(): BuildPlan {
  return {
    version: 1,
    country: 'NG',
    ground: 'unknown',
    access: 'good',
    mains: 'unknown',
    tier: 'standard',
    delivery: 'owner',
    season: 'unknown',
    contingencyPercent: 10,
    updated: 0,
  }
}

/** Old or hand-edited documents must never crash the wizard. */
export function sanitizeBuildPlan(value: unknown): BuildPlan {
  const raw = (value ?? {}) as Partial<BuildPlan>
  const percent = Number(raw.contingencyPercent)
  const pick = <T extends string>(option: T | undefined, allowed: readonly T[], fallback: T): T =>
    option && allowed.includes(option) ? option : fallback
  return {
    version: 1,
    country: pick(
      raw.country,
      COUNTRIES.map((country) => country.id),
      'NG',
    ),
    region: typeof raw.region === 'string' ? raw.region.slice(0, 60) : undefined,
    city: typeof raw.city === 'string' ? raw.city.slice(0, 60) : undefined,
    ground: pick(
      raw.ground,
      GROUNDS.map((item) => item.id),
      'unknown',
    ),
    access: pick(
      raw.access,
      ACCESSES.map((item) => item.id),
      'good',
    ),
    mains: pick(
      raw.mains,
      MAINS.map((item) => item.id),
      'unknown',
    ),
    tier: pick(
      raw.tier,
      TIERS.map((item) => item.id),
      'standard',
    ),
    delivery: pick(
      raw.delivery,
      DELIVERIES.map((item) => item.id),
      'owner',
    ),
    season: pick(
      raw.season,
      SEASONS.map((item) => item.id),
      'unknown',
    ),
    contingencyPercent: Number.isFinite(percent) ? Math.min(50, Math.max(0, percent)) : 10,
    allowances:
      raw.allowances && typeof raw.allowances === 'object'
        ? {
            professionalFeesPercent: bounded(raw.allowances.professionalFeesPercent, 30),
            permits: bounded(raw.allowances.permits, 1e9),
            other: bounded(raw.allowances.other, 1e9),
          }
        : undefined,
    overrides: raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : undefined,
    updated: typeof raw.updated === 'number' && Number.isFinite(raw.updated) ? raw.updated : 0,
  }
}

const bounded = (value: number | undefined, max: number) =>
  Number.isFinite(value) && (value ?? 0) >= 0 ? Math.min(max, value as number) : undefined
