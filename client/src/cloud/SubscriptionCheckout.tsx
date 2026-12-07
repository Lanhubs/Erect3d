import { useEffect, useState } from 'react'
import { LoadingState } from '../app/LoadingState'
import type { BackendPlan, PricingPlan } from '../features/landing/pricing'
import { applyBackendPlanValues, pricingPlans } from '../features/landing/pricing'
import { AccountPanel } from './AccountPanel'
import { api } from './api'
import { useAccount } from './account'

function isBachsCheckoutUrl(value: string) {
  const url = new URL(value)
  return url.protocol === 'https:' && (url.hostname === 'bachs.io' || url.hostname.endsWith('.bachs.io'))
}

export function SubscriptionCheckout({
  backendPlanId,
  navigate,
}: {
  backendPlanId: PricingPlan['backendPlanId']
  navigate: (path: string) => void
}) {
  const user = useAccount((state) => state.user),
    checking = useAccount((state) => state.checking)
  const [plans, setPlans] = useState(pricingPlans),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const plan = plans.find((item) => item.backendPlanId === backendPlanId)

  useEffect(() => {
    let active = true
    void api
      .request<{ plans: BackendPlan[] }>('/billing/plans')
      .then(({ plans: serverPlans }) => {
        if (active) setPlans(applyBackendPlanValues(pricingPlans, serverPlans))
      })
      .catch(() => {
        if (active) setError('Current pricing could not be refreshed. Checkout will verify the amount.')
      })
    return () => {
      active = false
    }
  }, [])

  const beginCheckout = async () => {
    if (!plan || !user || busy) return
    setBusy(true)
    setError('')
    try {
      const checkout = await api.request<{ checkoutUrl: string }>('/billing/checkout', 'POST', {
        planId: plan.backendPlanId,
        successUrl: `${window.location.origin}/?billing=success`,
        cancelUrl: `${window.location.origin}/?billing=cancelled`,
      })
      if (!isBachsCheckoutUrl(checkout.checkoutUrl))
        throw new Error('The billing service returned an invalid BACHS checkout address.')
      window.location.assign(checkout.checkoutUrl)
    } catch (cause) {
      setError((cause as Error).message)
      setBusy(false)
    }
  }

  return (
    <main className="cloud-page pricing-checkout-page">
      <button type="button" onClick={() => navigate('/')}>
        Back to Erect3D pricing
      </button>
      <section className="pricing-checkout-panel" aria-labelledby="checkout-heading">
        <p className="eyebrow">SECURE SUBSCRIPTION CHECKOUT</p>
        <h1 id="checkout-heading">{plan?.name || 'Subscription plan'}</h1>
        {plan && (
          <>
            <p>{plan.description}</p>
            <p className="pricing-checkout-amount">
              ₦{plan.priceNgn.toLocaleString('en-NG')} <span>/ month</span>
            </p>
            <p>
              {plan.aiCredits} AI credits and {plan.guideGenerations} construction guide
              {plan.guideGenerations === 1 ? '' : 's'} per month.
            </p>
          </>
        )}
        {checking ? (
          <LoadingState compact label="Checking your account" />
        ) : !user ? (
          <>
            <p>
              Sign in or create an account to continue. You will review the order with BACHS before payment.
            </p>
            <AccountPanel />
          </>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={busy || !plan}
            onClick={() => void beginCheckout()}
          >
            {busy ? 'Connecting to BACHS…' : `Continue to BACHS checkout`}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        <p className="pricing-checkout-provider">
          BACHS.IO is the only payment provider. Erect3D does not collect or store your payment credentials.
        </p>
      </section>
    </main>
  )
}
