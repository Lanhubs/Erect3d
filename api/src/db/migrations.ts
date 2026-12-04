import type { Database } from '../db/connection'
import { matchesMigrationChecksum } from './migration-checksum'
import { fileURLToPath } from 'node:url'

/**
 * The migration files this build expects, in the order the runner applies them. The directory is
 * resolved from this module, so the API, the worker and the migration script all read one list.
 */
export function migrationFiles(): string[] {
  return [
    ...new Bun.Glob('*.sql').scanSync(fileURLToPath(new URL('../../migrations', import.meta.url))),
  ].sort()
}

export function migrationSource(name: string) {
  return new URL(`../../migrations/${name}`, import.meta.url)
}

/**
 * The files on disk that the database has not applied, and the applied files whose content
 * changed. A database behind the code answers every write that touches a new column with a driver
 * error, which reaches the client as an unexplained failure; this is the check that names it.
 */
export async function schemaStatus(db: Database): Promise<{ pending: string[]; changed: string[] }> {
  const applied = new Map<string, string>()
  try {
    const rows = await db`SELECT name,checksum FROM schema_migrations`
    for (const row of rows as { name: string; checksum: string }[]) applied.set(row.name, row.checksum)
  } catch {
    // A database without the ledger has applied nothing.
    return { pending: migrationFiles(), changed: [] }
  }
  const pending: string[] = [],
    changed: string[] = []
  for (const name of migrationFiles()) {
    const stored = applied.get(name)
    if (!stored) {
      pending.push(name)
      continue
    }
    const sql = await Bun.file(migrationSource(name)).text()
    if (!matchesMigrationChecksum(sql, stored)) changed.push(name)
  }
  return { pending, changed }
}
