import { afterAll, beforeAll, expect, test } from 'bun:test'
import { account, createProject, fixture, harness, MemoryStore, request, type Account } from './helpers'
import { uploadCad } from './cad-import-fixtures'
import { dxfPlanFixture } from './dxf-fixture'
import { dxfDocument, entity, section } from './dxf-builder'
import { Worker } from '../src/workers/runner'
import { analyze } from '../src/workers/analyze'
import { complete, type Job } from '../src/jobs/queue'
import { vectorManifest, type VectorManifest } from '../src/modules/cad/vector-manifest'
import { calibrationFromMetresPerPixel } from '../../client/src/geometry/autoScale'
import type { Candidate } from '../src/contracts/analysis'
import type { IntelligenceInput } from '../src/modules/ai/provider'

const store = new MemoryStore(),
  h = harness({ store, ai: true, config: { CAD_MAX_ENTITIES: 1000 } })
let owner: Account,
  plan = fixture(),
  dxfAssetId = '',
  manifest: VectorManifest | undefined,
  drawn = { rasterAssetId: '', manifestAssetId: '', width: 0, height: 0, metresPerPixel: 0 }
const sourceId = 'source_' + crypto.randomUUID()

beforeAll(async () => {
  await h.db`UPDATE jobs SET status='cancelled',completed_at=now() WHERE status IN ('queued','running')`
  owner = await account(h.app)
  await createProject(h.app, owner, plan)
  const uploaded = await uploadCad(h, owner, plan.id, dxfPlanFixture, 'image/vnd.dxf')
  expect(uploaded.status).toBe(201)
  dxfAssetId = uploaded.data.assetId
})
afterAll(async () => {
  h.limits.close()
  await h.db.close()
})

test('a converted drawing keeps its exact geometry in a manifest asset and a vector index', async () => {
  const convert = await request(h.app, owner, `/projects/${plan.id}/cad/convert`, 'POST', {
    sourceId,
    assetId: dxfAssetId,
  })
  expect(convert.status).toBe(202)
  const { jobId } = await convert.json()
  expect(await new Worker(h.db, h.config, store, undefined, h.metrics).runOnce(jobId)).toBe(true)
  const job = await (await request(h.app, owner, `/projects/${plan.id}/jobs/${jobId}`)).json()
  expect([job.status, job.failure_code]).toEqual(['completed', null])
  drawn = job.result
  expect(drawn.manifestAssetId).toBeString()
  const [asset] = await h.db`SELECT kind,mime,parent_id FROM assets WHERE id=${drawn.manifestAssetId}`
  expect(asset).toMatchObject({
    kind: 'component',
    mime: 'application/json',
    parent_id: drawn.rasterAssetId,
  })
  const [index] = await h.db`SELECT manifest_asset_id,source_id,page,units
    FROM cad_vector_indexes WHERE raster_asset_id=${drawn.rasterAssetId}`
  expect(index.manifest_asset_id).toBe(drawn.manifestAssetId)
  expect(index.source_id).toBe(sourceId)
  expect([index.page, index.units]).toEqual([1, 'mm'])
  const [stored] = await h.db`SELECT object_url FROM assets WHERE id=${drawn.manifestAssetId}`
  const bytes = await store.read(store.keyFromUrl(stored.object_url), 10_000_000)
  manifest = vectorManifest.parse(JSON.parse(new TextDecoder().decode(bytes)))
  expect(manifest.walls.length).toBeGreaterThan(0)
  expect(manifest.walls[0].id).toStartWith('vx_w_')
})

test('the analysis job reads the vector geometry and rebuilds the drawing centreline', async () => {
  const level = plan.buildings[0].levels[0],
    path = ['buildings', plan.buildings[0].id, 'levels', level.id],
    calibration = calibrationFromMetresPerPixel(drawn.width, drawn.height, drawn.metresPerPixel)
  const saved = await request(h.app, owner, `/projects/${plan.id}/operations`, 'POST', {
    operationId: 'operation_' + crypto.randomUUID(),
    baseRevision: 0,
    type: 'document.patch',
    entityId: sourceId,
    payload: {
      changes: [
        {
          action: 'put',
          path: ['sources', sourceId],
          value: {
            id: sourceId,
            name: 'Plan.dxf',
            mime: 'image/vnd.dxf',
            originalBytes: dxfPlanFixture.length,
            width: drawn.width,
            height: drawn.height,
            units: 'mm',
            metresPerPixel: drawn.metresPerPixel,
          },
        },
        { action: 'put', path: [...path, 'sourceId'], value: sourceId },
        { action: 'put', path: [...path, 'calibration'], value: calibration },
      ],
    },
  })
  expect(saved.status).toBe(200)
  const linked = await request(h.app, owner, `/projects/${plan.id}/sources/${sourceId}`, 'PUT', {
    originalAssetId: dxfAssetId,
    rasterAssetId: drawn.rasterAssetId,
  })
  expect(linked.status).toBe(204)
  const response = await request(h.app, owner, `/projects/${plan.id}/analysis`, 'POST', {
    sourceAssetId: drawn.rasterAssetId,
    sourceId,
    levelId: level.id,
    calibration,
    options: {
      mode: 'structure',
      engine: 'backend',
      purpose: 'rebuild',
      strategy: 'direct',
      cloudConsent: true,
    },
  })
  expect(response.status).toBe(202)
  const { analysisId } = await response.json()
  const [row] = await h.db`UPDATE jobs SET status='running',attempts=1,lease_owner='cad-vector',
      lease_expires_at=now()+interval '120 seconds' WHERE id=${analysisId} RETURNING *`
  const seen = new Map<string, Candidate>()
  const provider = {
    async interpret(input: IntelligenceInput) {
      for (const item of input.candidates) if (item.id.startsWith('vx_')) seen.set(item.id, item)
      return {
        proposal: {
          coordinatesVersion: 1 as const,
          coordinateSystem: 'normalized-image-top-left' as const,
          candidates: [],
          warnings: [],
        },
      }
    },
  }
  const result = await analyze(h.db, h.config, store, provider, row as Job, new AbortController().signal)
  await complete(h.db, row as Job, result)
  const walls = [...seen.values()].filter((item) => item.kind === 'wall')
  expect(walls.length).toBe(manifest!.walls.length)
  const review = await (await request(h.app, owner, `/analysis/${analysisId}`)).json()
  const rebuilt = review.result.proposal.candidates
  for (const wall of manifest!.walls) {
    const read = seen.get(wall.id)
    expect(read?.points[0], wall.id).toEqual(wall.points[0])
    expect(read?.points.at(-1), wall.id).toEqual(wall.points.at(-1))
    expect(rebuilt.find((item: Candidate) => item.id === wall.id)?.points, wall.id).toEqual(read?.points)
  }
}, 120000)

test('a drawing over the entity budget fails with a code and leaves no manifest', async () => {
  const lines = Array.from({ length: 1200 }, (_line, index) =>
    entity('LINE', [
      [8, 'WALLS'],
      [10, index],
      [20, 0],
      [11, index],
      [21, 100],
    ]),
  )
  const uploaded = await uploadCad(
    h,
    owner,
    plan.id,
    dxfDocument([section('ENTITIES', lines.flat())]),
    'image/vnd.dxf',
  )
  expect(uploaded.status).toBe(201)
  const abandoned = 'source_' + crypto.randomUUID()
  const convert = await request(h.app, owner, `/projects/${plan.id}/cad/convert`, 'POST', {
    sourceId: abandoned,
    assetId: uploaded.data.assetId,
  })
  expect(convert.status).toBe(202)
  const { jobId } = await convert.json()
  expect(await new Worker(h.db, h.config, store, undefined, h.metrics).runOnce(jobId)).toBe(true)
  const job = await (await request(h.app, owner, `/projects/${plan.id}/jobs/${jobId}`)).json()
  expect([job.status, job.failure_code]).toEqual(['failed', 'DXF_TOO_COMPLEX'])
  const [index] =
    await h.db`SELECT count(*)::int AS count FROM cad_vector_indexes WHERE source_id=${abandoned}`
  expect(index.count).toBe(0)
  const [assets] =
    await h.db`SELECT count(*)::int AS count FROM assets WHERE project_id=${plan.id} AND kind='component'`
  expect(assets.count).toBe(1)
}, 120000)

test('the original drawing is still refused as an analysis source', async () => {
  const level = plan.buildings[0].levels[0],
    calibration = calibrationFromMetresPerPixel(drawn.width, drawn.height, drawn.metresPerPixel)
  const response = await request(h.app, owner, `/projects/${plan.id}/analysis`, 'POST', {
    sourceAssetId: dxfAssetId,
    sourceId,
    levelId: level.id,
    calibration,
    options: { mode: 'structure', cloudConsent: true },
  })
  expect(response.status).toBe(422)
  expect((await response.json()).error.code).toBe('RASTER_REQUIRED')
})
