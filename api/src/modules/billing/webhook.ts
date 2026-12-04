import { BachsWebhookError, type WebhookEvent } from '@bachs/sdk'
import type { Context } from 'hono'
import type { Config } from '../../config/env'
import type { Database } from '../../db/connection'
import { ApiError } from '../../security/errors'
import { newId } from '../../security/tokens'
import { verifyBachsWebhook } from './bachs'
import { grantPlanCredits, PAID_PLANS, type PaidPlanId } from './credits'

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const parseMoney = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : 0
}

export async function processBachsEvent(db: Database, event: WebhookEvent) {
  return db.begin(async (tx) => {
    const [inserted] = await tx`INSERT INTO payment_webhook_events(id, provider, event_type, payload)
      VALUES (${event.id}, 'bachs', ${event.type}, ${event}::jsonb)
      ON CONFLICT(id) DO NOTHING RETURNING id`
    if (!inserted) return { duplicate: true }

    const data = (event.data || {}) as Record<string, unknown>
    const meta = ((data.metadata as Record<string, unknown> | undefined) || {}) as Record<string, unknown>
    const paymentId = text(meta.payment_id)
    const checkoutId = text(data.checkout_id) || text(data.id)
    const reference = text(data.reference)
    const providerPaymentId =
      text(data.payment_id) || (event.type.startsWith('payment.') ? text(data.id) : undefined)
    const providerSubId =
      text(data.subscription_id) || (event.type.startsWith('subscription.') ? text(data.id) : undefined)

    const [payment] = await tx`SELECT * FROM payments
      WHERE (${paymentId || null}::text IS NOT NULL AND id=${paymentId || null})
         OR (${checkoutId || null}::text IS NOT NULL AND checkout_id=${checkoutId || null})
         OR (${reference || null}::text IS NOT NULL AND reference=${reference || null})
      LIMIT 1 FOR UPDATE`

    const planId = (text(meta.plan_id) || payment?.plan_id) as PaidPlanId | undefined
    const userId = text(meta.user_id) || payment?.user_id

    if (
      [
        'checkout.completed',
        'payment.succeeded',
        'collection.succeeded',
        'subscription.activated',
        'subscription.renewed',
      ].includes(event.type)
    ) {
      if (!userId || !planId || !(planId in PAID_PLANS)) return { duplicate: false, ignored: true }
      const plan = PAID_PLANS[planId]
      const currency = (
        text(data.currency) ||
        text(data.billing_currency) ||
        payment?.currency ||
        'NGN'
      ).toUpperCase()
      const paidAmount = parseMoney(data.amount_paid ?? data.amount ?? payment?.amount_ngn ?? plan.priceNgn)
      if (currency !== 'NGN' || paidAmount + 0.01 < plan.priceNgn) {
        throw new ApiError(
          422,
          'WEBHOOK_AMOUNT_MISMATCH',
          'Payment amount or currency does not match plan pricing',
        )
      }

      const periodStart = data.current_period_start ? new Date(String(data.current_period_start)) : new Date()
      const periodEnd = data.current_period_end
        ? new Date(String(data.current_period_end))
        : new Date(periodStart.getTime() + 30 * 24 * 60 * 60 * 1000)

      let subId = payment?.subscription_id as string | undefined
      if (!subId && providerSubId) {
        const [existingSub] =
          await tx`SELECT id FROM subscriptions WHERE provider_subscription_id=${providerSubId} FOR UPDATE`
        subId = existingSub?.id
      }
      if (!subId) {
        const [latestSub] =
          await tx`SELECT id FROM subscriptions WHERE user_id=${userId} ORDER BY created_at DESC LIMIT 1 FOR UPDATE`
        subId = latestSub?.id || newId('sub')
      }
      await tx`INSERT INTO subscriptions(id,user_id,plan_id,provider,provider_subscription_id,status,current_period_start,current_period_end,cancel_at_period_end)
        VALUES (${subId},${userId},${planId},'bachs',${providerSubId ?? null},'active',${periodStart.toISOString()},${periodEnd.toISOString()},false)
        ON CONFLICT(id) DO UPDATE SET
          plan_id=EXCLUDED.plan_id,
          provider_subscription_id=COALESCE(EXCLUDED.provider_subscription_id,subscriptions.provider_subscription_id),
          status='active',
          current_period_start=EXCLUDED.current_period_start,
          current_period_end=EXCLUDED.current_period_end,
          cancel_at_period_end=false,
          updated_at=now()`

      if (payment) {
        await tx`UPDATE payments SET status='succeeded',subscription_id=${subId},provider_payment_id=COALESCE(${providerPaymentId ?? null},provider_payment_id),completed_at=now()
          WHERE id=${payment.id}`
      }
      await grantPlanCredits(tx, {
        userId,
        planId,
        subscriptionId: subId!,
        referenceId: event.id,
        periodStart,
        periodEnd,
      })
      return { duplicate: false, activated: true, userId, planId }
    }

    if (event.type === 'payment.failed' || event.type === 'checkout.expired') {
      if (payment) await tx`UPDATE payments SET status='failed' WHERE id=${payment.id} AND status='pending'`
    } else if (event.type === 'subscription.past_due' && providerSubId) {
      await tx`UPDATE subscriptions SET status='past_due',updated_at=now() WHERE provider_subscription_id=${providerSubId}`
    } else if (
      (event.type === 'subscription.cancelled' || event.type === 'subscription.canceled') &&
      providerSubId
    ) {
      await tx`UPDATE subscriptions SET status='cancelled',updated_at=now() WHERE provider_subscription_id=${providerSubId}`
    }
    return { duplicate: false }
  })
}

export function bachsWebhookHandler(db: Database, config: Config) {
  return async (context: Context) => {
    if (!config.BACHS_WEBHOOK_SECRET)
      throw new ApiError(503, 'WEBHOOK_NOT_CONFIGURED', 'Bachs webhook verification is not configured')
    const rawBody = await context.req.text()
    let event: WebhookEvent
    try {
      event = verifyBachsWebhook(rawBody, context.req.raw.headers, config.BACHS_WEBHOOK_SECRET)
    } catch (error) {
      if (error instanceof BachsWebhookError)
        throw new ApiError(400, 'WEBHOOK_SIGNATURE_INVALID', error.message)
      throw new ApiError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid webhook signature')
    }
    const result = await processBachsEvent(db, event)
    return context.json({ received: true, ...result })
  }
}
