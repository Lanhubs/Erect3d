import { describe, expect, test } from 'bun:test'
import { processBachsEvent } from '../src/modules/billing/webhook'
import type { WebhookEvent } from '@bachs/sdk'

function fakeDb() {
  const payments = new Map<
    string,
    { id: string; user_id: string; plan_id: string; reference: string; status: string }
  >()
  const subscriptions = new Map<string, { id: string; user_id: string; plan_id: string; status: string }>()
  const accounts = new Map<string, { ai_credits_available: number; guide_credits_available: number }>()
  const webhookEvents = new Set<string>()

  function findPayment(values: unknown[]) {
    return Array.from(payments.values()).find((p) => values.includes(p.id) || values.includes(p.reference))
  }

  function runSql(sql: string, values: unknown[]): { rows: unknown[] } {
    const s = sql.replace(/\s+/g, ' ').trim()
    if (s.startsWith('INSERT INTO payment_webhook_events')) {
      const id = values[0] as string
      if (webhookEvents.has(id)) return { rows: [] }
      webhookEvents.add(id)
      return { rows: [{ id }] }
    }
    if (s.startsWith('SELECT * FROM payments WHERE')) {
      return { rows: findPayment(values) ? [findPayment(values)!] : [] }
    }
    if (s.startsWith('INSERT INTO subscriptions')) {
      const id = values[0] as string
      subscriptions.set(id, {
        id,
        user_id: values[1] as string,
        plan_id: values[2] as string,
        status: 'active',
      })
      return { rows: [] }
    }
    if (s.startsWith("UPDATE payments SET status='succeeded'")) {
      const id = values.find((v) => typeof v === 'string' && payments.has(v)) as string
      payments.get(id)!.status = 'succeeded'
      return { rows: [] }
    }
    if (s.startsWith('INSERT INTO credit_accounts')) {
      const userId = values[0] as string
      if (!accounts.has(userId)) accounts.set(userId, { ai_credits_available: 0, guide_credits_available: 0 })
      return { rows: [] }
    }
    if (s.startsWith('UPDATE credit_accounts SET')) {
      const userId = values.find((v) => typeof v === 'string' && accounts.has(v)) as string
      const account = accounts.get(userId)!
      if (s.includes('ai_credits_available=')) {
        const m = sql.match(/ai_credits_available=(\d+)/)
        if (m) account.ai_credits_available = Number(m[1])
      }
      if (s.includes('guide_credits_available=')) {
        const m = sql.match(/guide_credits_available=(\d+)/)
        if (m) account.guide_credits_available = Number(m[1])
      }
      return { rows: [] }
    }
    return { rows: [] }
  }

  function dbFn(strings: TemplateStringsArray, ...values: unknown[]) {
    const sql = strings.reduce((acc, part, i) => acc + part + String(values[i] ?? ''), '')
    return Promise.resolve(runSql(sql, values).rows)
  }
  dbFn.begin = async (work: (tx: typeof dbFn) => Promise<unknown>) => work(dbFn)
  type CallableDb = typeof dbFn & { begin: typeof dbFn.begin }
  return { db: dbFn as unknown as CallableDb, payments, subscriptions, accounts }
}

function event(type: string, data: Record<string, unknown> = {}): WebhookEvent {
  return {
    id: `evt_${type}_${Date.now()}`,
    type,
    data: { id: `data_${type}`, ...data },
  } as unknown as WebhookEvent
}

describe('checkout.completed', () => {
  test('ignores duplicates and activates subscription with credits', async () => {
    const { db, subscriptions, accounts } = fakeDb()
    const evt = event('checkout.completed', {
      metadata: { user_id: 'u1', plan_id: 'premium', payment_id: 'pay-1' },
      checkout_id: 'chk-1',
      reference: 'ref-1',
      current_period_start: '2026-12-01T00:00:00Z',
      current_period_end: '2027-01-01T00:00:00Z',
    })
    await db`INSERT INTO payments(id,user_id,plan_id,provider,reference,currency,amount_ngn,status,metadata)
      VALUES ('pay-1','u1','premium','bachs','ref-1','NGN',15000,'pending',${{ planId: 'premium' }}::jsonb)`
    const r1 = await processBachsEvent(db as any, evt)
    expect(r1.activated).toBe(true)
    expect((await processBachsEvent(db as any, evt)).duplicate).toBe(true)
    const sub = Array.from(subscriptions.values())[0]
    expect(sub!.status).toBe('active')
    const acct = accounts.get('u1')!
    expect(acct.ai_credits_available).toBe(60)
    expect(acct.guide_credits_available).toBe(4)
  })
})
