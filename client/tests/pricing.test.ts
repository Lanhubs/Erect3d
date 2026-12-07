import { expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useAccount } from '../src/cloud/account'
import { SubscriptionCheckout } from '../src/cloud/SubscriptionCheckout'
import { applyBackendPlanValues, pricingPlans } from '../src/features/landing/pricing'

test('pricing presentation defines three plans and merges authoritative backend prices and allowances', () => {
  const updated = applyBackendPlanValues(pricingPlans, [
    { id: 'personal', priceNgn: 5000, monthlyAiCredits: 15, monthlyGuideCredits: 1 },
    { id: 'plus', priceNgn: 9500, monthlyAiCredits: 35, monthlyGuideCredits: 2 },
    { id: 'premium', priceNgn: 15000, monthlyAiCredits: 60, monthlyGuideCredits: 4 },
  ])
  expect(updated).toHaveLength(3)
  expect(
    updated.map(({ name, backendPlanId, priceNgn, aiCredits, guideGenerations }) => ({
      name,
      backendPlanId,
      priceNgn,
      aiCredits,
      guideGenerations,
    })),
  ).toEqual([
    { name: 'Personal', backendPlanId: 'personal', priceNgn: 5000, aiCredits: 15, guideGenerations: 1 },
    { name: 'Plus', backendPlanId: 'plus', priceNgn: 9500, aiCredits: 35, guideGenerations: 2 },
    { name: 'Professional', backendPlanId: 'premium', priceNgn: 15000, aiCredits: 60, guideGenerations: 4 },
  ])
})

test('unimplemented tier claims are centrally marked planned', () => {
  expect(pricingPlans.find((plan) => plan.id === 'plus')?.features).toContainEqual({
    label: 'Higher processing priority',
    availability: 'planned',
  })
  expect(pricingPlans.find((plan) => plan.id === 'professional')?.features).toContainEqual({
    label: 'Priority support',
    availability: 'planned',
  })
})

test('subscription handoff requires an account before offering checkout', () => {
  useAccount.setState({ user: null, checking: false, error: '', generation: 0 })
  const signedOut = renderToStaticMarkup(
    createElement(SubscriptionCheckout, { backendPlanId: 'plus', navigate: () => {} }),
  )
  expect(signedOut).toContain('Sign in or create an account to continue')
  expect(signedOut).not.toContain('Continue to BACHS checkout')
  expect(signedOut).toContain('BACHS.IO is the only payment provider')
})
