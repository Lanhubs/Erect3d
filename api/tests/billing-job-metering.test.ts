import { expect, test } from 'bun:test'
import type { Job } from '../src/jobs/queue'
import { complete, fail } from '../src/jobs/queue'
import { reserveOperationCredit } from '../src/modules/billing/credits'

function fakeDb() {
  const accounts = new Map([
    [
      'user-1',
      {
        ai_credits_available: 2,
        ai_credits_reserved: 0,
        guide_credits_available: 0,
        guide_credits_reserved: 0,
        period_end: new Date(Date.now() + 60_000),
      },
    ],
  ])
  const entitlements = new Map()
  const transactions: Array<{
    userId: string
    kind: string
    bucket: string
    referenceType: string
    referenceId: string
  }> = []

  function runSql(sql: string, values: unknown[]) {
    const statement = sql.replace(/\s+/g, ' ').trim()
    if (statement.startsWith('INSERT INTO credit_accounts')) return []
    if (statement.startsWith('INSERT INTO introductory_entitlements')) {
      entitlements.set(values[0], true)
      return []
    }
    if (statement.startsWith('SELECT pg_advisory_xact_lock')) return []
    if (statement.startsWith('SELECT * FROM credit_accounts')) {
      const account = accounts.get(String(values[0]))
      return account ? [{ ...account }] : []
    }
    if (statement.startsWith('SELECT * FROM introductory_entitlements'))
      return [{ granted_operations: 1, used_operations: 0, reserved_at: null }]
    if (statement.includes('ai_credits_available=ai_credits_available-1')) {
      const account = accounts.get(String(values[0]))!
      account.ai_credits_available--
      account.ai_credits_reserved++
      return []
    }
    if (statement.includes('ai_credits_reserved=GREATEST(0,ai_credits_reserved-1)')) {
      const account = accounts.get(String(values[0]))!
      account.ai_credits_reserved--
      if (statement.includes('ai_credits_available=ai_credits_available+1'))
        account.ai_credits_available++
      return []
    }
    if (statement.startsWith('INSERT INTO credit_transactions')) {
      const kind = statement.match(/VALUES \(\?,\?,'(reserve|finalize|release)'/)?.[1]
      const isReserve = kind === 'reserve'
      transactions.push({
        userId: String(values[1]),
        kind: kind ?? '',
        bucket: isReserve ? statement.match(/,'reserve','(ai|guide|introductory)'/)?.[1] ?? '' : String(values[2]),
        referenceType: String(values[isReserve ? 2 : 3]),
        referenceId: String(values[isReserve ? 3 : 4]),
      })
      return []
    }
    if (statement.startsWith('SELECT user_id,bucket FROM credit_transactions')) {
      const transaction = transactions.find(
        (item) =>
          item.referenceType === values[0] &&
          item.referenceId === values[1] &&
          item.kind === 'reserve',
      )
      return transaction ? [{ user_id: transaction.userId, bucket: transaction.bucket }] : []
    }
    if (statement.startsWith('SELECT id FROM credit_transactions')) {
      const transaction = transactions.find(
        (item) =>
          item.referenceType === values[0] &&
          item.referenceId === values[1] &&
          ['finalize', 'release'].includes(item.kind),
      )
      return transaction ? [{ id: 'terminal' }] : []
    }
    if (statement.startsWith('UPDATE jobs SET status=')) return [{ id: 'job-1' }]
    return []
  }

  function dbFn(strings: TemplateStringsArray, ...values: unknown[]) {
    return Promise.resolve(runSql(strings.join('?'), values))
  }
  dbFn.begin = async (work: (tx: typeof dbFn) => Promise<unknown>) => work(dbFn)
  return { db: dbFn as typeof dbFn & { begin: typeof dbFn.begin }, accounts, transactions }
}

const job: Job = {
  id: 'job-1',
  project_id: 'project-1',
  actor_id: 'user-1',
  kind: 'test.job',
  payload: {},
  request_id: 'request-1',
  attempts: 1,
  max_attempts: 1,
  lease_owner: 'worker-1',
}

test('completed AI jobs finalize their reserved credit', async () => {
  const { db, accounts, transactions } = fakeDb()
  await reserveOperationCredit(db as never, job.actor_id, 'interpret', 'job', job.id)
  expect(await complete(db as never, job, { ok: true })).toBe(true)
  expect(accounts.get(job.actor_id)).toMatchObject({ ai_credits_available: 1, ai_credits_reserved: 0 })
  expect(transactions.map(({ kind }) => kind)).toEqual(['reserve', 'finalize'])
})

test('failed AI jobs release their reserved credit', async () => {
  const { db, accounts, transactions } = fakeDb()
  await reserveOperationCredit(db as never, job.actor_id, 'interpret', 'job', job.id)
  await fail(db as never, job, 'PROVIDER_UNAVAILABLE', false)
  expect(accounts.get(job.actor_id)).toMatchObject({ ai_credits_available: 2, ai_credits_reserved: 0 })
  expect(transactions.map(({ kind }) => kind)).toEqual(['reserve', 'release'])
})
