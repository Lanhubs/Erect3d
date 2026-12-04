import { describe, expect, test } from 'bun:test'

/** Minimal in-memory fake database for credits-module tests. */
function fakeDb() {
  const accounts = new Map<
    string,
    {
      ai_credits_available: number
      ai_credits_reserved: number
      guide_credits_available: number
      guide_credits_reserved: number
      period_start: Date | null
      period_end: Date | null
    }
  >()
  const entitlements = new Map<
    string,
    {
      granted_operations: number
      used_operations: number
      used_action: string | null
      job_id: string | null
      reserved_at: Date | null
      consumed_at: Date | null
    }
  >()

  function runSql(sql: string, values: unknown[]): { rows: unknown[] } {
    const s = sql.replace(/\s+/g, ' ').trim()
    if (s.startsWith('INSERT INTO credit_accounts')) {
      const userId = values[0] as string
      if (!accounts.has(userId)) {
        accounts.set(userId, {
          ai_credits_available: 0,
          ai_credits_reserved: 0,
          guide_credits_available: 0,
          guide_credits_reserved: 0,
          period_start: null,
          period_end: null,
        })
      }
      return { rows: [] }
    }
    if (s.startsWith('INSERT INTO introductory_entitlements')) {
      const userId = values[0] as string
      if (!entitlements.has(userId)) {
        entitlements.set(userId, {
          granted_operations: 1,
          used_operations: 0,
          used_action: null,
          job_id: null,
          reserved_at: null,
          consumed_at: null,
        })
      }
      return { rows: [] }
    }
    if (s.startsWith('SELECT * FROM credit_accounts WHERE user_id')) {
      const userId = values[0] as string
      const account = accounts.get(userId)
      return { rows: account ? [{ ...account }] : [] }
    }
    if (s.startsWith('SELECT * FROM introductory_entitlements WHERE user_id')) {
      const userId = values[0] as string
      const ent = entitlements.get(userId)
      return { rows: ent ? [{ ...ent }] : [] }
    }
    if (s.startsWith('UPDATE credit_accounts SET')) {
      const userId = values.find((v) => typeof v === 'string' && accounts.has(v as string)) as string
      const account = accounts.get(userId)
      if (!account) return { rows: [] }
      if (s.includes('period_end=')) {
        const m = sql.match(/period_end=([^,)]+)/)
        if (m) account.period_end = m[1] === 'null' ? null : new Date(m[1])
      }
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
    if (s.startsWith('SELECT id FROM credit_transactions WHERE reference_type')) {
      return { rows: [] }
    }
    if (s.startsWith('UPDATE credit_accounts SET')) {
      const userId = values.find((v) => typeof v === 'string' && accounts.has(v as string)) as string
      const account = accounts.get(userId)
      if (!account) return { rows: [] }
      if (s.includes('ai_credits_available=')) {
        const m = sql.match(/ai_credits_available=(\d+)/)
        if (m) account.ai_credits_available = Number(m[1])
      }
      if (s.includes('guide_credits_available=')) {
        const m = sql.match(/guide_credits_available=(\d+)/)
        if (m) account.guide_credits_available = Number(m[1])
      }
      if (s.includes('period_end=')) {
        const m = sql.match(/period_end=([^,)]+)/)
        if (m) account.period_end = m[1] === 'null' ? null : new Date(m[1])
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
  return {
    db: dbFn as unknown as CallableDb,
    accounts,
    entitlements,
  }
}

describe('grantPlanCredits', () => {
  test('grants plan credits to a credit account and is idempotent by reference', async () => {
    const { db, accounts } = fakeDb()
    const { grantPlanCredits } = await import('../src/modules/billing/credits')
    await grantPlanCredits(db as any, {
      userId: 'user-4',
      planId: 'premium',
      subscriptionId: 'sub-1',
      referenceId: 'evt-1',
      periodStart: new Date('2026-12-01T00:00:00Z'),
      periodEnd: new Date('2027-01-01T00:00:00Z'),
    })
    const account = accounts.get('user-4')
    expect(account).toBeDefined()
    expect(account!.ai_credits_available).toBe(60)
    expect(account!.guide_credits_available).toBe(4)
    expect(account!.period_end).toEqual(new Date('2027-01-01T00:00:00Z'))

    // Second call with same referenceId is a no-op
    await grantPlanCredits(db as any, {
      userId: 'user-4',
      planId: 'premium',
      subscriptionId: 'sub-1',
      referenceId: 'evt-1',
      periodStart: new Date('2026-12-01T00:00:00Z'),
      periodEnd: new Date('2027-01-01T00:00:00Z'),
    })
    expect(account!.ai_credits_available).toBe(60)
  })
})
