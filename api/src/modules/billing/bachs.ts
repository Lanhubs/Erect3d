import { Bachs, webhooks, type WebhookHeaders } from '@bachs/sdk'
import type { Config } from '../../config/env'
import type { PaidPlan } from './credits'

export function createBachsClient(config: Config) {
  if (!config.BACHS_API_KEY) return null
  return new Bachs({ apiKey: config.BACHS_API_KEY })
}

export async function createBachsSubscriptionCheckout(
  config: Config,
  input: {
    user: { id: string; email: string; name: string }
    plan: PaidPlan
    paymentId: string
    reference: string
    successUrl: string
    cancelUrl: string
  },
) {
  const client = createBachsClient(config)
  if (!client) throw new Error('BACHS_API_KEY is not configured')
  const productId = {
    personal: config.BACHS_PRODUCT_PERSONAL,
    plus: config.BACHS_PRODUCT_PLUS,
    premium: config.BACHS_PRODUCT_PREMIUM,
  }[input.plan.id]
  const metadata = {
    user_id: input.user.id,
    plan_id: input.plan.id,
    payment_id: input.paymentId,
    billing_cycle: 'monthly',
  }
  const common = {
    customer: { email: input.user.email, name: input.user.name },
    billing_currency: 'NGN',
    payment_method_types: ['NGN_CARD' as const, 'NGN_BANK_TRANSFER' as const],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    reference: input.reference,
    metadata,
  }
  return client.checkoutSessions.create(
    productId
      ? { ...common, product_cart: [{ product_id: productId, quantity: 1 }] }
      : { ...common, pricing: { currency: 'NGN', amount: `${input.plan.priceNgn}.00`, price_type: 'fixed' } },
    { idempotencyKey: input.reference },
  )
}

export async function cancelBachsSubscription(config: Config, providerSubscriptionId: string) {
  const client = createBachsClient(config)
  if (!client) return null
  return client.subscriptions.cancel(providerSubscriptionId, { cancel_at_period_end: true })
}

export function verifyBachsWebhook(
  rawBody: string | Uint8Array,
  headers: WebhookHeaders,
  secret: string,
  toleranceSeconds = 300,
) {
  return webhooks.constructEvent(rawBody, headers, secret, { toleranceSeconds })
}
