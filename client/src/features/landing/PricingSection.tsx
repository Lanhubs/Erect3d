import { useEffect, useState } from 'react'
import { api } from '../../cloud/api'
import { refreshAccount, useAccount } from '../../cloud/account'
import type { BackendPlan, PricingPlan } from './pricing'
import { applyBackendPlanValues, pricingPlans } from './pricing'

type BillingStatus = {
  billingEnforced: boolean
  introductory: { remaining: number }
  credits: { aiAvailable: number; guideAvailable: number; periodEnd: string | null }
  subscription: { planId: string; status: string; currentPeriodEnd: string | null } | null
}

const faqs = [
  {
    question: 'Can I use Erect3D without subscribing?',
    answer:
      'Yes. Every new account receives one complimentary AI operation. The core 2D and 3D workspace remains available after it is used.',
  },
  {
    question: 'What happens after my complimentary AI operation?',
    answer:
      'You can continue editing and exploring your projects. Further premium AI operations require an appropriate subscription entitlement.',
  },
  {
    question: 'What are AI credits used for?',
    answer:
      'Credits cover computationally intensive work such as interpreting a floor plan, creating a plan with the AI assistant and intelligent design modifications.',
  },
  {
    question: 'Does normal 3D editing consume credits?',
    answer:
      'No. Normal 2D and 3D editing, ordinary camera movement and local rendering do not use AI credits.',
  },
  {
    question: 'What happens when I exhaust my monthly credits?',
    answer:
      'Existing projects and normal editing remain available. Additional premium AI operations require an appropriate entitlement; unused operations are not promised or treated as unlimited.',
  },
  {
    question: 'Can I cancel my subscription?',
    answer:
      'The billing service supports cancellation at the end of the current period. A self-service subscription management screen is not yet available in the workspace.',
  },
  {
    question: 'Will I lose my projects if my subscription expires?',
    answer:
      'No. Subscription expiry does not delete projects. You can continue to access and edit your saved work.',
  },
  {
    question: 'What is included in a construction guide?',
    answer:
      'A guide includes an eight-stage construction outline, quantities and cost estimates, and separates measurements from assumptions. It is planning support, not a substitute for professional engineering or site advice.',
  },
]

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString('en-NG')}`
}

export function PricingSection({
  onChoosePlan,
  onStartDesigning,
}: {
  onChoosePlan: (backendPlanId: PricingPlan['backendPlanId']) => void
  onStartDesigning: () => void
}) {
  const user = useAccount((state) => state.user)
  const userId = user?.id
  const [plans, setPlans] = useState(pricingPlans),
    [planMessage, setPlanMessage] = useState('Confirming current prices...'),
    [usage, setUsage] = useState<{ userId: string; status: BillingStatus }>(),
    [usageMessage, setUsageMessage] = useState<{ userId: string; message: string }>()
  const currentUsage = userId && usage?.userId === userId ? usage.status : undefined,
    currentUsageMessage = userId && usageMessage?.userId === userId ? usageMessage.message : ''
  const billingResult =
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('billing')
  const billingNotice =
    billingResult === 'success'
      ? 'BACHS returned you to Erect3D. Subscription access updates after payment confirmation.'
      : billingResult === 'cancelled'
        ? 'Checkout was cancelled. No subscription was activated.'
        : ''

  useEffect(() => {
    let active = true
    void api
      .request<{ plans: BackendPlan[] }>('/billing/plans')
      .then(({ plans: serverPlans }) => {
        if (!active) return
        setPlans(applyBackendPlanValues(pricingPlans, serverPlans))
        setPlanMessage('Prices and monthly allowances are confirmed by the billing service.')
      })
      .catch(() => {
        if (active) setPlanMessage('Checkout confirms current pricing and allowances before payment.')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    void refreshAccount()
  }, [])

  useEffect(() => {
    if (!userId) return
    let active = true
    void api
      .request<BillingStatus>('/billing/status')
      .then((status) => {
        if (active) {
          setUsage({ userId, status })
          setUsageMessage({ userId, message: '' })
        }
      })
      .catch(() => {
        if (active) setUsageMessage({ userId, message: 'Usage balances are temporarily unavailable.' })
      })
    return () => {
      active = false
    }
  }, [userId])

  return (
    <section className="pricing-section" id="pricing" aria-labelledby="pricing-heading">
      {billingNotice && (
        <p className="pricing-billing-notice" role="status">
          {billingNotice}
        </p>
      )}
      <header className="pricing-intro">
        <p className="eyebrow">PRICING</p>
        <h2 id="pricing-heading">Professional architectural design, within reach.</h2>
        <p>
          From your first floor plan to detailed 3D visualizations and construction planning, choose the tools
          and intelligence that match your workflow.
        </p>
      </header>

      <section className="introductory-access" aria-labelledby="introductory-heading">
        <div>
          <p className="eyebrow">A FIRST OPERATION, ON US</p>
          <h3 id="introductory-heading">Start with Erect3D for free.</h3>
          <p>
            Every new account receives one complimentary AI operation. Choose between interpreting an existing
            floor plan or creating a new one with the AI assistant.
          </p>
          <p>
            After your introductory operation, you keep access to the core 2D and 3D workspace. This is a
            one-time welcome operation, not a recurring monthly allowance.
          </p>
        </div>
        <button type="button" className="button button-secondary" onClick={onStartDesigning}>
          Start Designing
        </button>
      </section>

      <div className="pricing-plan-grid">
        {plans.map((plan) => (
          <article
            className={`pricing-card${plan.highlight ? ' pricing-card-highlight' : ''}`}
            key={plan.id}
            aria-labelledby={`pricing-${plan.id}`}
          >
            <header className="pricing-card-header">
              <div className="pricing-plan-name">
                <h3 id={`pricing-${plan.id}`}>{plan.name}</h3>
                {plan.highlight && <span className="pricing-best-value">BEST VALUE</span>}
              </div>
              <p>{plan.description}</p>
            </header>
            <div className="pricing-price">
              <strong>{formatNaira(plan.priceNgn)}</strong>
              <span>/ month</span>
            </div>
            <div className="pricing-allowances">
              <p>
                <strong>{plan.aiCredits}</strong> AI credits / month
              </p>
              <p>
                <strong>{plan.guideGenerations}</strong> construction guide
                {plan.guideGenerations === 1 ? '' : 's'} / month
              </p>
            </div>
            <ul className="pricing-feature-list">
              {plan.features.map((feature) => (
                <li key={feature.label}>
                  <span>{feature.label}</span>
                  {feature.availability === 'planned' && (
                    <span className="pricing-feature-status">Planned</span>
                  )}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={`button ${plan.highlight ? 'button-primary' : 'button-secondary'} pricing-cta`}
              onClick={() => onChoosePlan(plan.backendPlanId)}
            >
              {plan.cta}
            </button>
          </article>
        ))}
      </div>
      <p className="pricing-authority-note" role="status">
        {planMessage} All payments are processed through BACHS.IO.
      </p>

      <section className="credit-explanation" aria-labelledby="credit-heading">
        <div>
          <p className="eyebrow">AI CREDITS</p>
          <h3 id="credit-heading">Your subscription. Your creative capacity.</h3>
        </div>
        <div>
          <p>
            AI credits power computationally intensive operations such as architectural interpretation,
            AI-assisted floor-plan creation and intelligent design modifications. Your available credits are
            visible in your account.
          </p>
          <ul>
            <li>Credits renew according to the subscription billing cycle.</li>
            <li>Failed AI operations do not consume credits.</li>
            <li>Normal 2D and 3D editing does not consume AI credits.</li>
            <li>Ordinary camera movement and local rendering do not consume AI credits.</li>
            <li>Construction guide allowances are tracked separately.</li>
            <li>Remaining AI and construction guide balances are shown below when signed in.</li>
          </ul>
        </div>
      </section>

      {user && (
        <section className="pricing-usage" aria-labelledby="usage-heading">
          <h3 id="usage-heading">Your current usage</h3>
          {currentUsage ? (
            <>
              <ul>
                <li>Complimentary AI operations remaining: {currentUsage.introductory.remaining}</li>
                <li>AI credits remaining: {currentUsage.credits.aiAvailable}</li>
                <li>Construction guide generations remaining: {currentUsage.credits.guideAvailable}</li>
              </ul>
              {!currentUsage.billingEnforced && (
                <p role="status">
                  Subscription usage enforcement is disabled on this server; these balances are informational
                  only.
                </p>
              )}
            </>
          ) : (
            <p role="status">{currentUsageMessage || 'Loading account balances…'}</p>
          )}
        </section>
      )}

      <section className="pricing-faq" aria-labelledby="pricing-faq-heading">
        <div className="pricing-faq-heading">
          <p className="eyebrow">PRICING FAQ</p>
          <h3 id="pricing-faq-heading">A few practical details.</h3>
        </div>
        <div className="pricing-faq-list">
          {faqs.map((item) => (
            <details key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </section>
  )
}
