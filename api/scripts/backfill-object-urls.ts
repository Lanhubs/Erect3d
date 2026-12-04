import { connect } from '../src/db/connection'
import { readConfig } from '../src/config/env'
import { localScheme, r2ObjectUrl } from '../src/storage/object-url'

/**
 * The asset migration backfills every locator in the transitional `local://` form so it needs no
 * storage configuration. This one-off script rewrites those rows to the endpoint form once the
 * deployment's own configuration is known. It is idempotent and touches nothing else.
 */
const config = readConfig()
if (config.STORAGE_BACKEND !== 'r2') {
  console.log(`Storage backend is ${config.STORAGE_BACKEND}; its locators are already canonical.`)
  process.exit(0)
}
const db = connect(config)
try {
  const rows = await db`SELECT id, object_url FROM assets WHERE object_url LIKE ${`${localScheme}%`}`
  let updated = 0
  for (const row of rows) {
    const key = row.object_url.slice(localScheme.length),
      url = r2ObjectUrl(config.R2_ENDPOINT!, config.R2_BUCKET!, key)
    await db`UPDATE assets SET object_url=${url} WHERE id=${row.id} AND object_url=${row.object_url}`
    updated++
  }
  console.log(`Rewrote ${updated} of ${rows.length} transitional locators to the R2 endpoint form.`)
} finally {
  await db.close()
}
