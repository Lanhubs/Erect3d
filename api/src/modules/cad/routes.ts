import { Hono } from 'hono'
import { z } from 'zod'
import type { Database } from '../../db/connection'
import type { Config } from '../../config/env'
import type { ApiEnv } from '../../middleware/types'
import type { ObjectStore } from '../../storage/objects'
import { requireStore } from '../../storage/objects'
import { body, param } from '../../contracts/http'
import { id } from '../../contracts/primitives'
import { authorize } from '../../security/permissions'
import { ApiError } from '../../security/errors'
import { idempotent } from '../../security/idempotency'
import { enqueue } from '../../jobs/queue'
import { cadMimeToFormat } from './signature'
import { cadCapabilities } from './capabilities'

const convertSchema = z
  .object({ sourceId: id, assetId: id, page: z.number().int().positive().optional() })
  .strict()

export function cadRoutes(db: Database, config: Config, store?: ObjectStore) {
  const routes = new Hono<ApiEnv>()
  routes.post('/:projectId/cad/convert', async (context) => {
    const projectId = param(context, 'projectId'),
      actor = context.get('actor'),
      input = await body(context, convertSchema)
    requireStore(store)
    const result = await idempotent(
      db,
      actor.id,
      `cad.convert:${projectId}`,
      context.req.header('Idempotency-Key'),
      input,
      async (tx) => {
        await authorize(tx, actor, projectId, 'edit')
        const [asset] =
          await tx`SELECT mime,kind FROM assets WHERE id=${input.assetId} AND project_id=${projectId} AND state='ready'`
        const format = asset ? cadMimeToFormat(asset.mime) : null
        if (!format || asset.kind !== 'source')
          throw new ApiError(422, 'INVALID_ASSET', 'Upload a DWG or DXF source before converting it')
        if (format === 'dwg' && !(await cadCapabilities(config)).dwgImport)
          throw new ApiError(
            503,
            'DWG_CONVERTER_UNAVAILABLE',
            'DWG needs a server-side converter; re-export the drawing as DXF',
          )
        const [linked] =
          await tx`SELECT s.raster_asset_id,s.width,s.height,s.page,a.metadata,v.units,v.units_origin,v.manifest_asset_id
            FROM source_plans s JOIN assets a ON a.id=s.raster_asset_id
            LEFT JOIN cad_vector_indexes v ON v.raster_asset_id=s.raster_asset_id
            WHERE s.project_id=${projectId} AND s.source_id=${input.sourceId} AND s.original_asset_id=${input.assetId}`
        if (linked?.raster_asset_id)
          return {
            jobId: null,
            rasterAssetId: linked.raster_asset_id,
            manifestAssetId: linked.manifest_asset_id || null,
            width: linked.width,
            height: linked.height,
            units: linked.units || 'unknown',
            unitsOrigin: linked.units_origin || 'header',
            metresPerPixel: linked.metadata?.metresPerPixel ?? null,
            page: linked.page || 1,
            pages: linked.metadata?.pages || 1,
          }
        return {
          jobId: await enqueue(tx, actor, projectId, 'cad.convert', input, context.get('requestId'), 0, 1),
          format,
        }
      },
    )
    return context.json(result, 202)
  })
  return routes
}
