import { describe, expect, test } from 'bun:test'
import { processBachsEvent } from '../src/modules/billing/webhook'
import type { WebhookEvent } from '@bachs/sdk'

function fakeDb() {
  const subscriptions = new Map<string, { id: string; user_id: string; plan_id: string; status: string }>()
  const payments = new Map<string, { id: string; user_id: string; reference: string; status: string }>()
  const webhookEvents = new Set<string>()

  function runSql(sql: string, values: unknown[]): { rows: unknown[] } {
    const s = sql.replace(/\s+/g, ' ').trim()
    if (s.startsWith('INSERT INTO payment_webhook_events')) {
      const id = values[0] as string
      if (webhookEvents.has(id)) return { rows: [] }
      webhookEvents.add(id)
      return { rows: [{ id }] }
    }
    if (s.startsWith('SELECT * FROM payments WHERE')) {
      const p = Array.from(payments.values()).find(
        (p) => values.includes(p.id) || values.includes(p.reference),
      )
      return { rows: p ? [p] : [] }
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
    if (s.startsWith('UPDATE subscriptions SET')) {
      const id = values.find((v) => typeof v === 'string' && subscriptions.has(v)) as string
      const sub = subscriptions.get(id)!
      if (s.includes("status='past_due'")) sub.status = 'past_due'
      if (s.includes("status='cancelled'")) sub.status = 'cancelled'
      return { rows: [] }
    }
    if (s.startsWith("UPDATE payments SET status='failed'")) {
      const id = values.find((v) => typeof v === 'string' && payments.has(v)) as string
      payments.get(id)!.status = 'failed'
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
  return { db: dbFn as unknown as CallableDb, subscriptions, payments }
}

function event(type: string, data: Record<string, unknown> = {}): WebhookEvent {
  return {
    id: `evt_${type}_${Date.now()}`,
    type,
    data: { id: `data_${type}`, ...data },
  } as unknown as WebhookEvent
}

describe('subscription past_due', () => {
  test('marks subscription as past_due', async () => {
    const { db, subscriptions } = fakeDb()
    subscriptions.set('sub-1', { id: 'sub-1', user_id: 'u1', plan_id: 'personal', status: 'active' })
    await processBachsEvent(
      db as any,
      event('subscription.past_due', { id: 'sub-1', subscription_id: 'sub-1' }),
    )
    expect(subscriptions.get('sub-1')!.status).toBe('past_due')
  })
})

describe('subscription cancelled', () => {
  test('marks subscription as cancelled', async () => {
    const { db, subscriptions } = fakeDb()
    subscriptions.set('sub-1', { id: 'sub-1', user_id: 'u1', plan_id: 'personal', status: 'active' })
    await processBachsEvent(
      db as any,
      event('subscription.canceled', { id: 'sub-1', subscription_id: 'sub-1' }),
    )
    expect(subscriptions.get('sub-1')!.status).toBe('cancelled')
  })
})

describe('payment.failed', () => {
  test('marks payment as failed', async () => {
    const { db, payments } = fakeDb()
    payments.set('pay-1', { id: 'pay-1', user_id: 'u1', reference: 'ref-1', status: 'pending' })
    await processBachsEvent(
      db as any,
      event('payment.failed', { metadata: { payment_id: 'pay-1' }, payment_id: 'pay-1' }),
    )
    expect(payments.get('pay-1')!.status).toBe('failed')
  })
})
