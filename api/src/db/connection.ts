import { SQL } from 'bun'
import { readFileSync } from 'node:fs'
import type { Config } from '../config/env'
export type Database = SQL
export function connect(config: Config) {
  const url = new URL(config.DATABASE_URL)
  const poolSize = Number(url.searchParams.get('pool_size') || '10')
  const tlsMode = url.searchParams.get('sslmode') || 'disable'
  const serverName = url.searchParams.get('ssl_server_name') || url.hostname
  const caFile = url.searchParams.get('ssl_ca_file') || undefined
  return new SQL(config.DATABASE_URL, {
    max: poolSize,
    idleTimeout: 30,
    connectionTimeout: 10,
    tls:
      tlsMode === 'verify-full'
        ? {
            rejectUnauthorized: true,
            serverName,
            ...(caFile ? { ca: readFileSync(caFile, 'utf8') } : {}),
          }
        : false,
    onconnect: () => {},
    onclose: () => {},
  })
}
