import type { Database } from '../db/connection'
import { vectorCandidates, vectorGeometry, type VectorGeometry } from '../modules/cad/vector-index'
import { vectorManifest } from '../modules/cad/vector-manifest'

export type VectorEvidence = {
  /** The exact geometry of the drawing, bounded so it cannot swamp the prompt. */
  geometry: VectorGeometry
  /** The same reading as candidates, so it joins the list the interpreter already reads. */
  candidates: ReturnType<typeof vectorCandidates>
}

/**
 * The vector reading stored beside the analysed raster. The drawing stated this geometry exactly,
 * so it is evidence rather than a measurement that must be rediscovered.
 */
export async function readVectorEvidence(
  db: Database,
  sourceAssetId: string,
): Promise<VectorEvidence | undefined> {
  const [row] = await db`SELECT payload FROM cad_vector_indexes WHERE raster_asset_id=${sourceAssetId}`
  if (!row) return undefined
  const parsed = vectorManifest.safeParse(row.payload)
  if (!parsed.success) return undefined
  const manifest = parsed.data
  return {
    geometry: vectorGeometry(manifest),
    candidates: vectorCandidates(manifest),
  }
}
