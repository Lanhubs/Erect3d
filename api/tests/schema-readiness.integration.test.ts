import { expect, test } from 'bun:test'
import { harness } from './helpers'

/**
 * A database behind the code answers every write that touches a new column with a driver error
 * the client cannot read. The readiness contract is where that gap is named.
 */
test('readiness reports the migration files the database has not applied', async () => {
  const h = harness()
  const response = await h.app.request('/ready')
  const body = await response.json()
  expect(response.status).toBe(200)
  expect(body.status).toBe('ready')
  expect(body.schema).toEqual({ pending: [], changed: [] })
})

test('the check compares the ledger with the migration files the build carries', async () => {
  const h = harness()
  const files = await h.db`SELECT name FROM schema_migrations ORDER BY name`
  expect(files.length).toBeGreaterThan(0)
  const status = await h.readiness.schema()
  expect(status.pending).toEqual([])
  expect(status.changed).toEqual([])
})
