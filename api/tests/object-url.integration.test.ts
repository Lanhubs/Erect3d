import { afterAll, expect, test } from 'bun:test'
import sharp from 'sharp'
import { account, createProject, harness, MemoryStore, origin, request } from './helpers'

const store = new MemoryStore(),
  h = harness({ store })
afterAll(async () => {
  h.limits.close()
  await h.db.close()
})

const drawing = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="white"/></svg>',
)

test('every stored file is referenced by a URL that still resolves to its object key', async () => {
  const user = await account(h.app),
    project = await createProject(h.app, user),
    bytes = await sharp(drawing).png().toBuffer()
  const created = await h.app.request(
    `/api/v1/projects/${project.id}/assets/optimized-upload?name=Plan.png&kind=source&mime=image%2Fpng`,
    {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: user.cookie,
        'X-CSRF-Token': user.csrf,
        'Content-Type': 'image/png',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: new Uint8Array(bytes),
    },
  )
  expect(created.status).toBe(201)
  const upload = await created.json()
  expect(store.keyFromUrl(upload.objectUrl)).toContain(`private/${project.id}/${upload.assetId}`)

  const [asset] = await h.db`SELECT object_url FROM assets WHERE id=${upload.assetId}`
  expect(asset.object_url).toBe(upload.objectUrl)
  expect(await store.read(store.keyFromUrl(asset.object_url), 10000)).toBeInstanceOf(Uint8Array)

  const columns = await h.db`SELECT column_name FROM information_schema.columns
    WHERE table_name='assets' AND column_name='object_key'`
  expect(columns).toHaveLength(0)
})

test('no endpoint returns a bare object key and every response carries the stored URL', async () => {
  const user = await account(h.app),
    project = await createProject(h.app, user),
    bytes = await sharp(drawing).png().toBuffer()
  const upload = await (
    await h.app.request(
      `/api/v1/projects/${project.id}/assets/optimized-upload?name=Plan.png&kind=source&mime=image%2Fpng`,
      {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: user.cookie,
          'X-CSRF-Token': user.csrf,
          'Content-Type': 'image/png',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: new Uint8Array(bytes),
      },
    )
  ).json()

  const list = await (await request(h.app, user, `/projects/${project.id}/assets`)).json()
  expect(list.items[0].objectUrl).toBe(upload.objectUrl)
  expect(JSON.stringify(list)).not.toContain('object_key')

  const download = await (
    await request(h.app, user, `/projects/${project.id}/assets/${upload.assetId}/download`)
  ).json()
  expect(download.objectUrl).toBe(upload.objectUrl)
  expect(download.downloadUrl).toContain(store.keyFromUrl(upload.objectUrl))
})

test('the purge job carries the URL rather than a bare key', async () => {
  const user = await account(h.app),
    project = await createProject(h.app, user),
    bytes = await sharp(drawing).png().toBuffer()
  const upload = await (
    await h.app.request(
      `/api/v1/projects/${project.id}/assets/optimized-upload?name=Plan.png&kind=source&mime=image%2Fpng`,
      {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: user.cookie,
          'X-CSRF-Token': user.csrf,
          'Content-Type': 'image/png',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: new Uint8Array(bytes),
      },
    )
  ).json()
  // The upload above is written straight to its final key, so only a delete schedules a purge.
  const deleted = await request(h.app, user, `/projects/${project.id}/assets/${upload.assetId}`, 'DELETE')
  expect(deleted.status).toBe(204)
  const [job] = await h.db`SELECT payload FROM jobs WHERE project_id=${project.id} AND kind='asset.purge'`
  expect(job.payload.objectUrl).toBe(upload.objectUrl)
  expect(job.payload.key).toBeUndefined()
})
