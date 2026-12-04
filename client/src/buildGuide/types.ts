import type { Building } from '../domain/types'

export type CountryCode = 'NG' | 'GH' | 'KE' | 'CI' | 'custom'
export type GroundCondition = 'flat' | 'slope' | 'rocky' | 'unknown'
export type SiteAccess = 'good' | 'poor'
export type MainsServices = 'connected' | 'none' | 'unknown'
export type QualityTier = 'basic' | 'standard' | 'premium'
export type DeliveryMethod = 'owner' | 'contractor' | 'mixed'
export type SeasonChoice = 'dry' | 'wet' | 'unknown'

/** What the user told the wizard about where and how they will build. */
export type BuildPlan = {
  version: 1
  country: CountryCode
  region?: string
  city?: string
  ground: GroundCondition
  access: SiteAccess
  mains: MainsServices
  tier: QualityTier
  delivery: DeliveryMethod
  season: SeasonChoice
  contingencyPercent: number
  allowances?: { professionalFeesPercent?: number; permits?: number; other?: number }
  overrides?: Partial<RateOverrides>
  updated: number
}

export type RateRange = { low: number; high: number }
export type RateLine = RateRange & { label: string; unit: string; note?: string }
export type RateOverrides = Partial<Record<string, RateRange>>

/**
 * Indicative baseline prices for one country. Every figure is a planning range,
 * never a quotation, and every line can be overridden by the user in the wizard.
 */
export type RateCard = {
  id: CountryCode
  country: string
  currency: string
  symbol: string
  /** Baseline date so stale rates are visible. */
  asOf: string
  source: string
  materials: Record<string, RateLine>
  labour: Record<string, RateLine>
  /** Trade day rates used for crew briefing only, never summed into the budget. */
  trades: Record<string, RateLine>
}

export type CostLine = {
  label: string
  unit: string
  quantity: number
  cost: RateRange
  basis: string
  /** True for finish/fixture lines that the quality tier scales. */
  tiered?: boolean
}

export type BudgetPhase = {
  id: string
  label: string
  lines: CostLine[]
  subtotal: RateRange
  note?: string
}

export type MaterialLine = {
  label: string
  quantity: number
  unit: string
  note?: string
}

export type ProgrammePhase = {
  id: string
  label: string
  crew: string
  weeks: RateRange
  dependsOn?: string
}

export type Programme = {
  phases: ProgrammePhase[]
  total: RateRange
  overlapsNote: string
  /** Share of the works budget spent by the end of each phase, in build order. */
  cashflow: { id: string; label: string; share: number; cumulative: number }[]
}

export type GuideTask = { text: string; trade?: string }
export type GuidePhase = {
  id: string
  label: string
  who: string
  tasks: GuideTask[]
  checks: string[]
  safety: string[]
  verify?: string
  verified?: string[]
  assumed?: string[]
}

export type ScheduleTable = {
  id: string
  label: string
  columns: string[]
  rows: (string | number)[][]
  note?: string
}

export type ReadinessCheck = { id: string; status: 'ok' | 'warn'; message: string }

export type InterpretedModel = {
  buildingName: string
  floors: {
    sourceId?: string
    name: string
    elevation: number
    floorToFloorHeight?: number
    roomArea: number
    rooms: { name: string; category?: string; area: number }[]
    walls: number
    doors: number
    windows: number
    passages: number
    columns: number
    stairs: number
    ramps: number
  }[]
  roof?: { shape: string; material: string; pitch: number }
}

export type Estimate = {
  plan: BuildPlan
  card: Pick<RateCard, 'id' | 'country' | 'currency' | 'symbol' | 'asOf' | 'source'>
  readiness: ReadinessCheck[]
  /** Model details are optional for older saved guide snapshots. */
  interpretedModel?: InterpretedModel
  summary: {
    floorArea: number
    grossArea: number
    storeys: number
    roofArea: number
    wallArea: number
    perimeter: number
  }
  budget: BudgetPhase[]
  totals: {
    works: RateRange
    contingency: RateRange
    allowances: RateRange
    total: RateRange
    perM2: RateRange
    tiers: { shell: RateRange; standard: RateRange; premium: RateRange }
  }
  materials: MaterialLine[]
  programme: Programme
  schedules: ScheduleTable[]
  guide: GuidePhase[]
}

/** Input to the engine: the current model and the user's answers. */
export type EstimateInput = {
  building: Building
  plan: BuildPlan
}
