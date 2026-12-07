import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { billingRoutes } from '../src/modules/billing/routes'
import { PAID_PLANS } from '../src/modules/billing/credits'
import { sessionGuard } from '../src/middleware/auth'
import type { Config } from '../src/config/env'
import type { Database } from '../src/db/connection'
import { ApiError } from '../src/security/errors'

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
  BACHS_PRODUCT_PERSONAL: 'prod_personal',
  BACHS_PRODUCT_PLUS: 'prod_plus',
  BACHS_PRODUCT_PREMIUM: 'prod_premium',
  LOG_LEVEL: 'info',
} as Config

/** Minimal fake database for billing route tests. */
function fakeDb() {
  const payments = new Map<
    string,
    {
      id: string
      user_id: string
      plan_id: string
      checkout_id: string | null
      checkout_url: string | null
      reference: string
      currency: string
      amount_ngn: number
      status: string
      metadata: unknown
    }
  >()

  function runSql(sql: string, values: unknown[]): { rows: unknown[] } {
    const s = sql.replace(/\s+/g, ' ').trim()
    if (s.startsWith('INSERT INTO payments')) {
      const id = values[0] as string
      payments.set(id, {
        id,
        user_id: values[1] as string,
        plan_id: values[2] as string,
        checkout_id: null,
        checkout_url: null,
        reference: values[3] as string,
        currency: 'NGN',
        amount_ngn: values[4] as number,
        status: 'pending',
        metadata: values[5],
      })
      return { rows: [] }
    }
    if (s.startsWith('UPDATE payments SET checkout_id=')) {
      const id = values.find((v) => typeof v === 'string' && payments.has(v as string)) as string
      const p = payments.get(id)
      if (p) {
        p.checkout_id = values[0] as string
        p.checkout_url = values[1] as string
      }
      return { rows: [] }
    }
    if (s.startsWith("UPDATE payments SET status='failed'")) {
      const id = values.find((v) => typeof v === 'string' && payments.has(v as string)) as string
      const p = payments.get(id)
      if (p) p.status = 'failed'
      return { rows: [] }
    }
    return { rows: [] }
  }

  function dbFn(strings: TemplateStringsArray, ...values: unknown[]) {
    const sql = strings.reduce((acc, part, i) => acc + part + String(values[i] ?? ''), '')
    return Promise.resolve(runSql(sql, values).rows)
  }
  dbFn.begin = async (work: (tx: typeof dbFn) => Promise<unknown>) => work(dbFn)

  return {
    db: dbFn as unknown as never,
    payments,
  }
}

function testApp(db: Database, config: Config, createCheckout?: unknown) {
  const app = new Hono()
  app.use('*', async (c, next) => {
    ;(c as any).set('actor', { id: 'user-1', email: 'u@example.com', name: 'U', sessionId: 's1' })
    await next()
  })
  app.onError((error, c) => {
    if (error instanceof ApiError) {
      return c.json({ error: { code: error.code, message: error.message } }, error.status)
    }
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' } }, 500)
  })
  app.route('/api/v1/billing', billingRoutes(db as Database, config, createCheckout as any))
  return app
}

describe('/plans', () => {
  test('returns all three plans with NGN pricing', async () => {
    const app = testApp({} as unknown as Database, baseConfig)
    const res = await app.request('/api/v1/billing/plans')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.provider).toBe('bachs')
    expect(body.currency).toBe('NGN')
    expect(body.plans).toHaveLength(3)
    expect(body.plans[0].id).toBe('personal')
    expect(body.plans[0].priceNgn).toBe(5000)
    expect(body.plans[1]).toMatchObject({
      id: 'plus',
      priceNgn: 9500,
      monthlyAiCredits: 35,
      monthlyGuideCredits: 2,
    })
    expect(body.plans[2]).toMatchObject({ id: 'premium', name: 'Professional', priceNgn: 15000 })
  })

  test('plan catalog is available before a user signs in', async () => {
    const app = new Hono()
    app.use(
      '*',
      sessionGuard(
        (() => {
          throw new Error('Public plan lookup must not query an account session')
        }) as unknown as Database,
        baseConfig,
      ),
    )
    app.route('/api/v1/billing', billingRoutes({} as Database, baseConfig))
    const res = await app.request('/api/v1/billing/plans')
    expect(res.status).toBe(200)
    expect((await res.json()).plans).toHaveLength(3)
  })
})

describe('/checkout', () => {
  test('creates a pending payment and returns a Bachs checkout URL', async () => {
    const { db, payments } = fakeDb()
    const checkoutUrl = 'https://bachs.io/checkout/chk_123'
    const checkoutId = 'chk_123'
    const fakeCreateCheckout = async () => ({ checkout_id: checkoutId, checkout_url: checkoutUrl })

    const app = testApp(db, baseConfig, fakeCreateCheckout)

    const res = await app.request('/api/v1/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
      body: JSON.stringify({ planId: 'personal', successUrl: 'http://localhost:5173/success' }),
    })

    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.paymentId).toBeDefined()
    expect(body.checkoutId).toBe(checkoutId)
    expect(body.checkoutUrl).toBe(checkoutUrl)
    expect(body.reference).toBeDefined()

    const payment = Array.from(payments.values())[0]
    expect(payment.plan_id).toBe('personal')
    expect(payment.status).toBe('pending')
    expect(payment.amount_ngn).toBe(5000)
    expect(payment.checkout_id).toBe(checkoutId)
  })

  test('routes Plus checkout through the backend-authoritative BACHS plan price', async () => {
    const { db, payments } = fakeDb(),
      app = testApp(db, baseConfig, async () => ({
        checkout_id: 'chk_plus',
        checkout_url: 'https://bachs.io/checkout/chk_plus',
      })),
      res = await app.request('/api/v1/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: 'plus' }),
      })
    expect(res.status).toBe(201)
    expect([...payments.values()][0]).toMatchObject({
      plan_id: 'plus',
      amount_ngn: 9500,
      status: 'pending',
    })
  })

  test('rejects checkout for an unknown plan with 422', async () => {
    const { db } = fakeDb()
    const app = testApp(db, baseConfig)

    const res = await app.request('/api/v1/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-2' },
      body: JSON.stringify({ planId: 'nonexistent' }),
    })

    expect(res.status).toBe(422)
  })
})

describe('PAID_PLANS constant', () => {
  test('matches the prices used in routes', () => {
    expect(PAID_PLANS.personal.priceNgn).toBe(5000)
    expect(PAID_PLANS.premium.priceNgn).toBe(15000)
  })
})
