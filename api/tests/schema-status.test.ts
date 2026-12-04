import { expect, test } from 'bun:test'
import type { Database } from '../src/db/connection'
import { migrationChecksum } from '../src/db/migration-checksum'
import { migrationFiles, migrationSource, schemaStatus } from '../src/db/migrations'
import { classifyUnexpectedError } from '../src/security/errors'

/**
 * A tagged-template stub stands in for the database, so the check that names an unapplied
 * migration is proved without a server and without touching a live schema.
 */
function stubDatabase(rows: { name: string; checksum: string }[]) {
  return (() => Promise.resolve(rows)) as unknown as Database
}

async function appliedLedger() {
  const rows = []
  for (const name of migrationFiles())
    rows.push({ name, checksum: migrationChecksum(await Bun.file(migrationSource(name)).text()) })
  return rows
}

test('the repository migrations are listed in the order they are applied', () => {
  const files = migrationFiles()
  expect(files.length).toBeGreaterThan(0)
  expect(files).toEqual([...files].sort())
  expect(files[0]).toBe('001_accounts.sql')
})

test('a migration the database has not applied is named, and nothing else is', async () => {
  const files = migrationFiles(),
    ledger = await appliedLedger()
  const missing = files[files.length - 1]
  const status = await schemaStatus(stubDatabase(ledger.filter((row) => row.name !== missing)))
  expect(status.pending).toEqual([missing])
  expect(status.changed).toEqual([])
})

test('an applied migration whose content changed is reported separately from a pending one', async () => {
  const files = migrationFiles(),
    ledger = await appliedLedger()
  const edited = files[files.length - 1]
  ledger[ledger.length - 1] = { name: edited, checksum: migrationChecksum('-- a different body') }
  const status = await schemaStatus(stubDatabase(ledger))
  expect(status.pending).toEqual([])
  expect(status.changed).toEqual([edited])
})

test('a database without the migration ledger has applied nothing', async () => {
  const failing = (() =>
    Promise.reject(new Error('relation "schema_migrations" does not exist'))) as unknown as Database
  const status = await schemaStatus(failing)
  expect(status.pending).toEqual(migrationFiles())
  expect(status.changed).toEqual([])
})

test('an unexpected failure is classified by the driver state, never by its message', () => {
  expect(classifyUnexpectedError({ code: '42703' })).toBe('SCHEMA_MISMATCH')
  expect(classifyUnexpectedError({ code: '42P01' })).toBe('SCHEMA_MISMATCH')
  expect(classifyUnexpectedError({ code: '23505' })).toBe('CONFLICT')
  expect(classifyUnexpectedError({ code: '08006' })).toBe('DATABASE_UNAVAILABLE')
  expect(classifyUnexpectedError({ code: '57014' })).toBe('DATABASE_TIMEOUT')
  expect(classifyUnexpectedError({ code: '23503' })).toBe('CONSTRAINT_VIOLATION')
  expect(classifyUnexpectedError(new Error('boom'))).toBe('INTERNAL_ERROR')
  expect(classifyUnexpectedError('boom')).toBe('INTERNAL_ERROR')
})
