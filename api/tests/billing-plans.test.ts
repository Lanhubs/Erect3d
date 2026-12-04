import { describe, expect, test } from 'bun:test'
import { PAID_PLANS, billingEnforced, type PaidPlanId } from '../src/modules/billing/credits'
import type { Config } from '../src/config/env'

describe('paid plan definitions', () => {
  test('personal plan is ₦5,000/mo with 15 AI credits and 1 guide credit', () => {
    const plan = PAID_PLANS.personal
    expect(plan.priceNgn).toBe(5000)
    expect(plan.monthlyAiCredits).toBe(15)
    expect(plan.monthlyGuideCredits).toBe(1)
    expect(plan.currency).toBe('NGN')
  })

  test('premium plan is ₦15,000/mo with 60 AI credits and 4 guide credits', () => {
    const plan = PAID_PLANS.premium
    expect(plan.name).toBe('Professional')
    expect(plan.priceNgn).toBe(15000)
    expect(plan.monthlyAiCredits).toBe(60)
    expect(plan.monthlyGuideCredits).toBe(4)
    expect(plan.currency).toBe('NGN')
  })

  test('plus is ₦9,500/mo with 35 AI credits and 2 guide credits', () => {
    const plan = PAID_PLANS.plus
    expect(plan.priceNgn).toBe(9500)
    expect(plan.monthlyAiCredits).toBe(35)
    expect(plan.monthlyGuideCredits).toBe(2)
    expect(plan.currency).toBe('NGN')
  })

  test('only the three published plans are paid plan ids', () => {
    const ids: PaidPlanId[] = Object.keys(PAID_PLANS) as PaidPlanId[]
    expect(ids).toEqual(['personal', 'plus', 'premium'])
  })
})

describe('billing enforcement flag', () => {
  const baseConfig: Config = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://localhost:5432/erect_test',
    ALLOWED_ORIGINS: 'http://localhost:5173',
    COOKIE_NAME: 'erect_session',
    SESSION_IDLE_SECONDS: 86400,
    SESSION_ABSOLUTE_SECONDS: 2592000,
    RATE_LIMIT_BACKEND: 'postgres',
    STORAGE_BACKEND: 'filesystem',
    STORAGE_ROOT: '/tmp/erect3d-test',
    STORAGE_SIGNING_KEY: 'test-signing-key',
    AI_DAILY_LIMIT: 25,
    BACHS_API_KEY: 'sk_test_abc123',
    BACHS_WEBHOOK_SECRET: 'whsec_test',
    LOG_LEVEL: 'info',
  } as Config

  test('is enforced in production with a Bachs key', () => {
    expect(billingEnforced({ ...baseConfig, NODE_ENV: 'production', BILLING_ENFORCED: undefined })).toBe(true)
  })

  test('is not enforced in development without a Bachs key', () => {
    expect(
      billingEnforced({
        ...baseConfig,
        NODE_ENV: 'development',
        BILLING_ENFORCED: undefined,
        BACHS_API_KEY: undefined,
      }),
    ).toBe(false)
  })

  test('is enforced when BILLING_ENFORCED=true regardless of env', () => {
    expect(billingEnforced({ ...baseConfig, NODE_ENV: 'development', BILLING_ENFORCED: 'true' })).toBe(true)
  })

  test('is not enforced when BILLING_ENFORCED=false regardless of env', () => {
    expect(billingEnforced({ ...baseConfig, NODE_ENV: 'production', BILLING_ENFORCED: 'false' })).toBe(false)
  })
})
