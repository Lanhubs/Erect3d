import type { Config } from '../../config/env'
import type { Database } from '../../db/connection'
import { ApiError } from '../../security/errors'
import { newId } from '../../security/tokens'

export type PaidPlanId = 'personal' | 'plus' | 'premium'
export type MeteredOperation = 'interpret' | 'create' | 'guide_ai' | 'guide_snapshot'
export type CreditSource = { bucket: 'introductory' | 'ai' | 'guide'; action?: 'interpret' | 'create' }
export type PaidPlan = {
  id: PaidPlanId
  name: string
  currency: 'NGN'
  priceNgn: number
  monthlyAiCredits: number
  monthlyGuideCredits: number
}

export const PAID_PLANS: Record<PaidPlanId, PaidPlan> = {
  personal: {
    id: 'personal',
    name: 'Personal',
    currency: 'NGN',
    priceNgn: 5000,
    monthlyAiCredits: 15,
    monthlyGuideCredits: 1,
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    currency: 'NGN',
    priceNgn: 9500,
    monthlyAiCredits: 35,
    monthlyGuideCredits: 2,
  },
  premium: {
    id: 'premium',
    name: 'Professional',
    currency: 'NGN',
    priceNgn: 15000,
    monthlyAiCredits: 60,
    monthlyGuideCredits: 4,
  },
}

export const billingEnforced = (config: Config) =>
  config.BILLING_ENFORCED === 'true' ||
  (config.BILLING_ENFORCED !== 'false' && (config.NODE_ENV === 'production' || Boolean(config.BACHS_API_KEY)))

export async function requireActiveSubscription(tx: Database, config: Config, userId: string) {
  if (!billingEnforced(config)) return
  const [sub] =
    await tx`SELECT 1 FROM subscriptions WHERE user_id=${userId} AND status='active' AND (current_period_end IS NULL OR current_period_end > now()) LIMIT 1`
  if (!sub) {
    throw new ApiError(
      402,
      'SUBSCRIPTION_REQUIRED',
      'An active Personal (₦5,000/mo), Plus (₦9,500/mo), or Professional (₦15,000/mo) subscription is required to invite collaborators.',
    )
  }
}

/**
 * Paid/credited users spend their credit balance at any pace without an arbitrary daily cap.
 * The daily limit applies only when billing is off and the user has no active subscription or credits.
 */
export async function enforceDailyLimitIfUnbilled(
  tx: Database,
  config: Config,
  userId: string,
  message: string,
) {
  if (billingEnforced(config)) return
  const [account] =
    await tx`SELECT ai_credits_available, guide_credits_available FROM credit_accounts WHERE user_id=${userId}`
  if ((account?.ai_credits_available ?? 0) > 0 || (account?.guide_credits_available ?? 0) > 0) return
  const [sub] = await tx`SELECT 1 FROM subscriptions WHERE user_id=${userId} AND status='active' LIMIT 1`
  if (sub) return
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`ai-quota:${userId}`},0))`
  const [usage] =
    await tx`SELECT count(*)::int AS count FROM ai_usage WHERE actor_id=${userId} AND created_at>now()-interval '24 hours'`
  if (usage.count >= config.AI_DAILY_LIMIT) throw new ApiError(429, 'AI_QUOTA', message)
}

export async function ensureBillingRecords(db: Database, userId: string) {
  await db`INSERT INTO introductory_entitlements(user_id) VALUES (${userId}) ON CONFLICT(user_id) DO NOTHING`
  await db`INSERT INTO credit_accounts(user_id) VALUES (${userId}) ON CONFLICT(user_id) DO NOTHING`
}

async function lockAccount(tx: Database, userId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`billing:${userId}`}, 0))`
  await ensureBillingRecords(tx, userId)
}

export async function reserveOperationCredit(
  tx: Database,
  userId: string,
  operation: MeteredOperation,
  referenceType: string,
  referenceId: string,
): Promise<CreditSource> {
  await lockAccount(tx, userId)
  const [account] = await tx`SELECT * FROM credit_accounts WHERE user_id=${userId} FOR UPDATE`
  const activePeriod = !account.period_end || new Date(account.period_end).getTime() > Date.now()

  if (operation === 'interpret' || operation === 'create') {
    const [intro] = await tx`SELECT * FROM introductory_entitlements WHERE user_id=${userId} FOR UPDATE`
    if (
      intro.used_operations === 0 &&
      !intro.reserved_at &&
      (!activePeriod || account.ai_credits_available === 0)
    ) {
      await tx`UPDATE introductory_entitlements SET reserved_at=now(),used_action=${operation},job_id=${referenceId} WHERE user_id=${userId}`
      await tx`INSERT INTO credit_transactions(id,user_id,kind,bucket,amount,reference_type,reference_id)
        VALUES (${newId('ctx')},${userId},'reserve','introductory',1,${referenceType},${referenceId}) ON CONFLICT DO NOTHING`
      return { bucket: 'introductory', action: operation }
    }
    if (activePeriod && account.ai_credits_available > 0) {
      await tx`UPDATE credit_accounts SET ai_credits_available=ai_credits_available-1,ai_credits_reserved=ai_credits_reserved+1,updated_at=now() WHERE user_id=${userId}`
      await tx`INSERT INTO credit_transactions(id,user_id,kind,bucket,amount,reference_type,reference_id)
        VALUES (${newId('ctx')},${userId},'reserve','ai',1,${referenceType},${referenceId}) ON CONFLICT DO NOTHING`
      return { bucket: 'ai' }
    }
    throw new ApiError(
      402,
      'SUBSCRIPTION_REQUIRED',
      'Your free introductory AI allowance is used. Choose a paid plan to continue.',
      { requiredUpgrade: true, operation },
    )
  }

  if (activePeriod && account.guide_credits_available > 0) {
    await tx`UPDATE credit_accounts SET guide_credits_available=guide_credits_available-1,guide_credits_reserved=guide_credits_reserved+1,updated_at=now() WHERE user_id=${userId}`
    await tx`INSERT INTO credit_transactions(id,user_id,kind,bucket,amount,reference_type,reference_id)
      VALUES (${newId('ctx')},${userId},'reserve','guide',1,${referenceType},${referenceId}) ON CONFLICT DO NOTHING`
    return { bucket: 'guide' }
  }
  throw new ApiError(
    402,
    'SUBSCRIPTION_REQUIRED',
    'Construction Guide generation requires an active subscription with available guide credits.',
    { requiredUpgrade: true, operation },
  )
}

export async function finalizeOperationCreditTx(tx: Database, referenceType: string, referenceId: string) {
  const [res] = await tx`SELECT user_id,bucket FROM credit_transactions
    WHERE reference_type=${referenceType} AND reference_id=${referenceId} AND kind='reserve' FOR UPDATE`
  if (!res) return
  const [done] = await tx`SELECT id FROM credit_transactions
    WHERE reference_type=${referenceType} AND reference_id=${referenceId} AND kind IN ('finalize','release')`
  if (done) return
  await lockAccount(tx, res.user_id)
  if (res.bucket === 'introductory') {
    await tx`UPDATE introductory_entitlements SET used_operations=1,consumed_at=now() WHERE user_id=${res.user_id} AND used_operations=0`
  } else if (res.bucket === 'ai') {
    await tx`UPDATE credit_accounts SET ai_credits_reserved=GREATEST(0,ai_credits_reserved-1),updated_at=now() WHERE user_id=${res.user_id}`
  } else {
    await tx`UPDATE credit_accounts SET guide_credits_reserved=GREATEST(0,guide_credits_reserved-1),updated_at=now() WHERE user_id=${res.user_id}`
  }
  await tx`INSERT INTO credit_transactions(id,user_id,kind,bucket,amount,reference_type,reference_id)
    VALUES (${newId('ctx')},${res.user_id},'finalize',${res.bucket},1,${referenceType},${referenceId}) ON CONFLICT DO NOTHING`
}

export async function finalizeOperationCredit(db: Database, referenceType: string, referenceId: string) {
  await db.begin((tx) => finalizeOperationCreditTx(tx, referenceType, referenceId))
}

export async function releaseOperationCreditTx(tx: Database, referenceType: string, referenceId: string) {
  const [res] = await tx`SELECT user_id,bucket FROM credit_transactions
    WHERE reference_type=${referenceType} AND reference_id=${referenceId} AND kind='reserve' FOR UPDATE`
  if (!res) return
  const [done] = await tx`SELECT id FROM credit_transactions
    WHERE reference_type=${referenceType} AND reference_id=${referenceId} AND kind IN ('finalize','release')`
  if (done) return
  await lockAccount(tx, res.user_id)
  if (res.bucket === 'introductory') {
    await tx`UPDATE introductory_entitlements SET reserved_at=NULL,used_action=NULL,job_id=NULL
      WHERE user_id=${res.user_id} AND used_operations=0 AND job_id=${referenceId}`
  } else if (res.bucket === 'ai') {
    await tx`UPDATE credit_accounts SET ai_credits_reserved=GREATEST(0,ai_credits_reserved-1),ai_credits_available=ai_credits_available+1,updated_at=now()
      WHERE user_id=${res.user_id}`
  } else {
    await tx`UPDATE credit_accounts SET guide_credits_reserved=GREATEST(0,guide_credits_reserved-1),guide_credits_available=guide_credits_available+1,updated_at=now()
      WHERE user_id=${res.user_id}`
  }
  await tx`INSERT INTO credit_transactions(id,user_id,kind,bucket,amount,reference_type,reference_id)
    VALUES (${newId('ctx')},${res.user_id},'release',${res.bucket},1,${referenceType},${referenceId}) ON CONFLICT DO NOTHING`
}

export async function releaseOperationCredit(db: Database, referenceType: string, referenceId: string) {
  await db.begin((tx) => releaseOperationCreditTx(tx, referenceType, referenceId))
}

export async function grantPlanCredits(
  tx: Database,
  input: {
    userId: string
    planId: PaidPlanId
    subscriptionId: string
    referenceId: string
    periodStart: Date
    periodEnd: Date
  },
) {
  await lockAccount(tx, input.userId)
  const [already] = await tx`SELECT id FROM credit_transactions
    WHERE reference_type='subscription' AND reference_id=${input.referenceId} AND kind='grant'`
  if (already) return
  const plan = PAID_PLANS[input.planId]
  await tx`UPDATE credit_accounts SET
      ai_credits_available=${plan.monthlyAiCredits},
      guide_credits_available=${plan.monthlyGuideCredits},
      period_start=${input.periodStart.toISOString()},
      period_end=${input.periodEnd.toISOString()},
      updated_at=now()
    WHERE user_id=${input.userId}`
  await tx`INSERT INTO credit_transactions(id,user_id,subscription_id,kind,bucket,amount,reference_type,reference_id) VALUES
    (${newId('ctx')},${input.userId},${input.subscriptionId},'grant','ai',${plan.monthlyAiCredits},'subscription',${input.referenceId}),
    (${newId('ctx')},${input.userId},${input.subscriptionId},'grant','guide',${plan.monthlyGuideCredits},'subscription',${input.referenceId})
    ON CONFLICT DO NOTHING`
}

export async function getBillingStatus(db: Database, userId: string) {
  await ensureBillingRecords(db, userId)
  const [intro] =
    await db`SELECT granted_operations,used_operations,used_action,reserved_at FROM introductory_entitlements WHERE user_id=${userId}`
  const [credits] =
    await db`SELECT ai_credits_available,ai_credits_reserved,guide_credits_available,guide_credits_reserved,period_start,period_end FROM credit_accounts WHERE user_id=${userId}`
  const [sub] =
    await db`SELECT id,plan_id,status,current_period_start,current_period_end,cancel_at_period_end FROM subscriptions WHERE user_id=${userId} ORDER BY created_at DESC LIMIT 1`
  const payments =
    await db`SELECT id,plan_id,amount_ngn,currency,status,reference,created_at FROM payments WHERE user_id=${userId} ORDER BY created_at DESC LIMIT 10`
  const reserved = intro.reserved_at && intro.used_operations === 0 ? 1 : 0
  return {
    plans: Object.values(PAID_PLANS),
    introductory: {
      granted: intro.granted_operations,
      used: intro.used_operations,
      reserved,
      remaining: Math.max(0, intro.granted_operations - intro.used_operations - reserved),
      usedAction: intro.used_action ?? null,
    },
    credits: {
      aiAvailable: credits.ai_credits_available,
      aiReserved: credits.ai_credits_reserved,
      guideAvailable: credits.guide_credits_available,
      guideReserved: credits.guide_credits_reserved,
      periodEnd: credits.period_end ? new Date(credits.period_end).toISOString() : null,
    },
    subscription: sub
      ? {
          id: sub.id,
          planId: sub.plan_id as PaidPlanId,
          status: sub.status as string,
          currentPeriodEnd: sub.current_period_end ? new Date(sub.current_period_end).toISOString() : null,
          cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
        }
      : null,
    payments,
  }
}
