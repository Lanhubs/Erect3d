import { afterAll, beforeAll, expect, test } from 'bun:test'
import sharp from 'sharp'
import { account, createProject, fixture, harness, MemoryStore, request, type Account } from './helpers'
import { bytesHash } from '../src/modules/assets/validation'
import { newId } from '../src/security/tokens'
const store = new MemoryStore(),
  h = harness({ store, ai: true })
let user: Account
beforeAll(async () => {
  user = await account(h.app)
})
afterAll(async () => {
  h.limits.close()
  await h.db.close()
})

/**
 * The client states the settings it would use now, and the server answers with the analysis that
 * used exactly those settings. The response therefore never has to carry them back.
 */
async function started(options: Record<string, unknown>) {
  const project = fixture(),
    level = project.buildings[0].levels[0],
    sourceId = newId('source'),
    assetId = newId('asset')
  const bytes = await sharp({ create: { width: 100, height: 100, channels: 3, background: 'white' } })
    .png()
    .toBuffer()
  const calibration = {
    a: { x: 0, z: 0 },
    b: { x: 100, z: 0 },
    knownMetres: 10,
    metresPerPixel: 0.1,
    method: 'auto' as const,
  }
  project.sources = [
    { id: sourceId, name: 'Plan', mime: 'image/png', originalBytes: bytes.length, width: 100, height: 100 },
  ]
  level.sourceId = sourceId
  level.calibration = calibration
  await createProject(h.app, user, project)
  const key = `private/${project.id}/${assetId}`
  await store.write(key, bytes)
  await h.db`INSERT INTO assets(id,project_id,actor_id,object_url,name,mime,size,kind,state,sha256,metadata)
    VALUES (${assetId},${project.id},${user.id},${store.objectUrl(key)},'Plan','image/png',${bytes.length},'source','ready',${bytesHash(bytes)},${{ width: 100, height: 100, orientation: 1 }}::jsonb)`
  const response = await request(h.app, user, `/projects/${project.id}/analysis`, 'POST', {
    sourceAssetId: assetId,
    sourceId,
    levelId: level.id,
    calibration,
    options: { mode: 'structure', cloudConsent: true, ...options },
  })
  expect(response.status).toBe(202)
  const { analysisId } = await response.json()
  return { analysisId, project, sourceId, levelId: level.id }
}

function lookup(state: Awaited<ReturnType<typeof started>>, options?: Record<string, unknown>) {
  const query = new URLSearchParams({ sourceId: state.sourceId, levelId: state.levelId })
  if (options) query.set('options', JSON.stringify(options))
  return request(h.app, user, `/projects/${state.project.id}/analysis?${query}`)
}

test('the analysis lookup answers with the analysis that used the stated settings', async () => {
  const state = await started({
    engine: 'backend',
    purpose: 'rebuild',
    designMode: 'creative',
  })
  const response = await lookup(state, {
    engine: 'backend',
    purpose: 'rebuild',
    designMode: 'creative',
    mode: 'full',
    complex: false,
    cloudConsent: true,
  })
  expect(response.status).toBe(200)
  expect((await response.json()).analysisId).toBe(state.analysisId)
})

test('the analysis lookup stays quiet when the settings differ', async () => {
  const state = await started({ engine: 'backend', purpose: 'rebuild', designMode: 'creative' })
  const other = await lookup(state, {
    engine: 'backend',
    purpose: 'rebuild',
    designMode: 'faithful',
    cloudConsent: true,
  })
  expect(await other.json()).toBeNull()
  const reference = await lookup(state, {
    engine: 'backend',
    purpose: 'rebuild',
    designMode: 'creative',
    styleReferenceAssetId: newId('asset'),
    cloudConsent: true,
  })
  expect(await reference.json()).toBeNull()
})

test('the analysis lookup without stated settings keeps answering with the latest one', async () => {
  const state = await started({ engine: 'backend', purpose: 'rebuild', designMode: 'creative' })
  const response = await lookup(state)
  expect((await response.json()).analysisId).toBe(state.analysisId)
})
