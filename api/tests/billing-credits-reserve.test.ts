import { describe, expect, test } from 'bun:test'

/** Minimal in-memory fake database for credits-module tests. The db object itself is a callable
 * tagged template (matching `db\`INSERT ...\`` in ensureBillingRecords) and also exposes `begin`
 * which passes the same callable as `tx` for transactional code. */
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
      if (s.includes('ai_credits_available=ai_credits_available-1')) account.ai_credits_available -= 1
      if (s.includes('ai_credits_reserved=ai_credits_reserved+1')) account.ai_credits_reserved += 1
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

describe('reserveOperationCredit', () => {
  test('reserves from introductory entitlement when no active period and no paid credits', async () => {
    const { db } = fakeDb()
    const { reserveOperationCredit } = await import('../src/modules/billing/credits')
    const source = await reserveOperationCredit(db as any, 'user-1', 'interpret', 'job', 'job-1')
    expect(source).toEqual({ bucket: 'introductory', action: 'interpret' })
  })

  test('reserves from ai credits when an active period exists', async () => {
    const { db, accounts } = fakeDb()
    accounts.set('user-2', {
      ai_credits_available: 15,
      ai_credits_reserved: 0,
      guide_credits_available: 4,
      guide_credits_reserved: 0,
      period_start: new Date(),
      period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    })
    const { reserveOperationCredit } = await import('../src/modules/billing/credits')
    const source = await reserveOperationCredit(db as any, 'user-2', 'interpret', 'job', 'job-2')
    expect(source).toEqual({ bucket: 'ai' })
    expect(accounts.get('user-2')!.ai_credits_available).toBe(14)
    expect(accounts.get('user-2')!.ai_credits_reserved).toBe(1)
  })

  test('throws 402 when no credits are available', async () => {
    const { db } = fakeDb()
    const { reserveOperationCredit } = await import('../src/modules/billing/credits')
    await expect(
      reserveOperationCredit(db as any, 'user-3', 'guide_ai', 'job', 'job-3'),
    ).rejects.toMatchObject({ status: 402, code: 'SUBSCRIPTION_REQUIRED' })
  })
})
