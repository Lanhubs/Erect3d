import type { Database } from '../../db/connection'
import type { Job } from '../../jobs/queue'
import { newId } from '../../security/tokens'
import { vectorManifest } from './vector-manifest'

export type VectorIndexLink = {
  rasterAssetId: string
  manifestAssetId: string | null
  sourceId: string
  page: number
  manifest: unknown
}

/**
 * Stores the vector reading beside the raster it describes. The exact geometry is authoritative
 * evidence, so it is kept where the interpreter can read it without the drawing again.
 */
export async function storeVectorIndex(db: Database, job: Job, link: VectorIndexLink) {
  const manifest = vectorManifest.parse(link.manifest)
  await db.begin(async (tx) => {
    await tx`INSERT INTO cad_vector_indexes(id,project_id,raster_asset_id,manifest_asset_id,source_id,page,units,units_origin,metres_per_unit,payload)
      VALUES (${newId('cadvec')},${job.project_id},${link.rasterAssetId},${link.manifestAssetId},${link.sourceId},${link.page},${manifest.units},${manifest.unitsOrigin},${manifest.metresPerUnit},${manifest}::jsonb)
      ON CONFLICT(raster_asset_id) DO UPDATE SET manifest_asset_id=EXCLUDED.manifest_asset_id,source_id=EXCLUDED.source_id,
      page=EXCLUDED.page,units=EXCLUDED.units,units_origin=EXCLUDED.units_origin,metres_per_unit=EXCLUDED.metres_per_unit,payload=EXCLUDED.payload`
  })
}

/** The vector reading of a raster, when one was stored for it. */
export async function readVectorIndex(db: Database, rasterAssetId: string) {
  const [row] = await db`SELECT payload FROM cad_vector_indexes WHERE raster_asset_id=${rasterAssetId}`
  if (!row) return null
  const parsed = vectorManifest.safeParse(row.payload)
  return parsed.success ? parsed.data : null
}
