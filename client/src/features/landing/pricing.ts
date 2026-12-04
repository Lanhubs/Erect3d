export type PricingFeature = {
  label: string
  availability: 'available' | 'planned'
}

export type PricingPlan = {
  id: 'personal' | 'plus' | 'professional'
  backendPlanId: 'personal' | 'plus' | 'premium'
  name: string
  priceNgn: number
  aiCredits: number
  guideGenerations: number
  description: string
  cta: string
  highlight: boolean
  features: PricingFeature[]
}

export type BackendPlan = {
  id: PricingPlan['backendPlanId']
  priceNgn: number
  monthlyAiCredits: number
  monthlyGuideCredits: number
}

export const pricingPlans: PricingPlan[] = [
  {
    id: 'personal',
    backendPlanId: 'personal',
    name: 'Personal',
    priceNgn: 5000,
    aiCredits: 15,
    guideGenerations: 1,
    description: 'For homeowners, students and individuals exploring architectural design.',
    cta: 'Choose Personal',
    highlight: false,
    features: [
      { label: 'AI floor-plan interpretation', availability: 'available' },
      { label: 'AI floor-plan creation', availability: 'available' },
      { label: 'AI architectural assistant', availability: 'available' },
      { label: 'Complete 2D and 3D editing workspace', availability: 'available' },
      { label: 'Standard material configurations', availability: 'available' },
      { label: 'Save and revisit projects', availability: 'available' },
      { label: 'Standard exports', availability: 'available' },
    ],
  },
  {
    id: 'plus',
    backendPlanId: 'plus',
    name: 'Plus',
    priceNgn: 9500,
    aiCredits: 35,
    guideGenerations: 2,
    description: 'For independent architects, designers and serious building planners.',
    cta: 'Get Plus',
    highlight: true,
    features: [
      { label: 'Everything in Personal', availability: 'available' },
      { label: 'More AI-assisted design modifications', availability: 'available' },
      { label: 'More detailed construction breakdowns', availability: 'available' },
      { label: 'Advanced material configurations', availability: 'planned' },
      { label: 'Higher processing priority', availability: 'planned' },
      { label: 'Enhanced export options', availability: 'planned' },
      { label: 'Increased project capacity', availability: 'planned' },
    ],
  },
  {
    id: 'professional',
    backendPlanId: 'premium',
    name: 'Professional',
    priceNgn: 15000,
    aiCredits: 60,
    guideGenerations: 4,
    description: 'For professional architects, building designers and small studios.',
    cta: 'Go Professional',
    highlight: false,
    features: [
      { label: 'Everything currently available in Plus', availability: 'available' },
      { label: 'Advanced AI design workflows', availability: 'available' },
      { label: 'More complex architectural interpretation', availability: 'available' },
      { label: 'Advanced construction planning', availability: 'available' },
      { label: 'Higher processing priority', availability: 'planned' },
      { label: 'Professional export options', availability: 'planned' },
      { label: 'Larger project capacity', availability: 'planned' },
      { label: 'Priority support', availability: 'planned' },
    ],
  },
]

export function applyBackendPlanValues(plans: PricingPlan[], backendPlans: BackendPlan[]) {
  const byId = new Map(backendPlans.map((plan) => [plan.id, plan]))
  return plans.map((plan) => {
    const authoritative = byId.get(plan.backendPlanId)
    return authoritative
      ? {
          ...plan,
          priceNgn: authoritative.priceNgn,
          aiCredits: authoritative.monthlyAiCredits,
          guideGenerations: authoritative.monthlyGuideCredits,
        }
      : plan
  })
}
