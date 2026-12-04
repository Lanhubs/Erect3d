import type { Database } from '../db/connection'
import type { Config } from '../config/env'
import type { ObjectStore } from '../storage/objects'
import type { RateLimiter } from '../security/rate-limit'
import { schemaStatus } from '../db/migrations'
import { log } from '../logging'
export class Readiness {
  private storageCheckedAt = 0
  constructor(
    private db: Database,
    private config: Config,
    private limits: RateLimiter,
    private store?: ObjectStore,
  ) {}
  async check() {
    await this.db`SELECT 1`
    if (this.config.RATE_LIMIT_BACKEND === 'redis') {
      await this.limits.ready()
      await this.limits.redis!.ping()
    }
    if (this.store && Date.now() - this.storageCheckedAt > 30000) {
      await this.store.probe()
      this.storageCheckedAt = Date.now()
    }
  }
  /** The migration files the database has not applied, and the applied files whose content changed. */
  async schema() {
    return schemaStatus(this.db)
  }
}

/**
 * A database behind the code fails every write that touches a new column with a driver error the
 * client cannot read. The process says so at startup, with the file names and the command that
 * applies them.
 */
export async function reportSchemaStatus(db: Database) {
  const status = await schemaStatus(db)
  if (status.pending.length || status.changed.length)
    log(
      'schema.pending_migrations',
      { pending: status.pending, changed: status.changed, command: 'bun run migrate' },
      'error',
    )
  return status
}
