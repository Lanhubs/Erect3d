import { Hono } from 'hono'
import { z } from 'zod'
import type { Config } from '../../config/env'
import type { Database } from '../../db/connection'
import { body, param } from '../../contracts/http'
import type { ApiEnv } from '../../middleware/types'
import { ApiError } from '../../security/errors'
import { newId } from '../../security/tokens'
import { cancelBachsSubscription, createBachsSubscriptionCheckout } from './bachs'
import { billingEnforced, getBillingStatus, PAID_PLANS } from './credits'

const checkoutInput = z
  .object({
    planId: z.enum(['personal', 'plus', 'premium']),
    successUrl: z.string().url().optional(),
    cancelUrl: z.string().url().optional(),
  })
  .strict()

function allowedReturnUrl(config: Config, candidate: string | undefined, fallbackPath: string) {
  const allowed = config.ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean)
  const base = allowed[0] || 'http://127.0.0.1:5173'
  if (!candidate) return `${base}${fallbackPath}`
  const parsed = new URL(candidate)
  if (!allowed.includes(parsed.origin)) throw new ApiError(400, 'VALIDATION', 'Untrusted redirect origin')
  return parsed.toString()
}

export function billingRoutes(
  db: Database,
  config: Config,
  createCheckout = createBachsSubscriptionCheckout,
) {
  const routes = new Hono<ApiEnv>()

  routes.get('/plans', (c) =>
    c.json({ provider: 'bachs', currency: 'NGN', plans: Object.values(PAID_PLANS) }),
  )

  routes.get('/status', async (c) => {
    const actor = c.get('actor')
    const status = await getBillingStatus(db, actor.id)
    return c.json({ ...status, provider: 'bachs', billingEnforced: billingEnforced(config) })
  })

  routes.post('/checkout', async (c) => {
    const actor = c.get('actor')
    const input = await body(c, checkoutInput)
    const plan = PAID_PLANS[input.planId]
    const paymentId = newId('pay')
    const reference = `erect3d_${plan.id}_${paymentId}`
    const successUrl = allowedReturnUrl(
      config,
      input.successUrl,
      `/?billing=success&ref=${encodeURIComponent(reference)}`,
    )
    const cancelUrl = allowedReturnUrl(config, input.cancelUrl, '/?billing=cancelled')

    await db`INSERT INTO payments(id,user_id,plan_id,provider,reference,currency,amount_ngn,status,metadata)
      VALUES (${paymentId},${actor.id},${plan.id},'bachs',${reference},'NGN',${plan.priceNgn},'pending',${{ planId: plan.id }}::jsonb)`

    try {
      const session = await createCheckout(config, {
        user: { id: actor.id, email: actor.email, name: actor.name },
        plan,
        paymentId,
        reference,
        successUrl,
        cancelUrl,
      })
      await db`UPDATE payments SET checkout_id=${session.checkout_id},checkout_url=${session.checkout_url} WHERE id=${paymentId}`
      return c.json(
        { paymentId, checkoutId: session.checkout_id, checkoutUrl: session.checkout_url, reference },
        201,
      )
    } catch (error) {
      await db`UPDATE payments SET status='failed' WHERE id=${paymentId} AND status='pending'`
      throw new ApiError(
        503,
        'PAYMENT_PROVIDER_UNAVAILABLE',
        error instanceof Error ? error.message : 'Unable to start Bachs checkout',
      )
    }
  })

  routes.post('/subscriptions/:subscriptionId/cancel', async (c) => {
    const actor = c.get('actor')
    const subscriptionId = param(c, 'subscriptionId')
    const [sub] = await db`SELECT * FROM subscriptions WHERE id=${subscriptionId} AND user_id=${actor.id}`
    if (!sub) throw new ApiError(404, 'NOT_FOUND', 'Subscription not found')
    if (sub.provider_subscription_id) {
      await cancelBachsSubscription(config, sub.provider_subscription_id).catch(() => {})
    }
    await db`UPDATE subscriptions SET cancel_at_period_end=true,updated_at=now() WHERE id=${subscriptionId}`
    return c.json({ id: subscriptionId, cancelAtPeriodEnd: true })
  })

  return routes
}
