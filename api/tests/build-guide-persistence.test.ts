import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import type { ApiEnv } from '../src/middleware/types'
import { buildGuideRoutes } from '../src/modules/build-guide/routes'
import { buildAuthoritativeGuide } from '../src/modules/build-guide/service'
import { fixture } from './helpers'

describe('authoritative server construction guide snapshots', () => {
  test('buildAuthoritativeGuide generates 8 stages with verified model summary from stored project', () => {
    const doc = fixture()
    const result = buildAuthoritativeGuide(doc, {
      version: 1,
      country: 'NG',
      ground: 'rocky',
      access: 'good',
      mains: 'connected',
      tier: 'standard',
      delivery: 'owner',
      season: 'dry',
      contingencyPercent: 10,
      updated: 0,
    })
    expect(result.buildingId).toBe(doc.buildings[0].id)
    expect(result.estimate.guide).toHaveLength(8)
    expect(result.estimate.guide.every((stage) => (stage.verified?.length ?? 0) > 0)).toBe(true)
    expect(result.estimate.guide.find((stage) => stage.id === 'substructure')?.assumed?.join(' ')).toContain(
      'rocky',
    )
  })

  test('build-guide history route enforces authorization and returns saved guide snapshots', async () => {
    const app = new Hono<ApiEnv>()
    const fakeRows = [
      {
        id: 'guide_1',
        project_id: 'project_1',
        actor_id: 'user_1',
        building_id: 'b_1',
        model_revision: 4,
        plan: {},
        estimate: {},
        narrative: null,
        job_id: null,
        created_at: new Date('2026-12-03T12:00:00Z'),
      },
    ]
    const db = ((strings: TemplateStringsArray) => {
      const q = strings.join(' ')
      if (q.includes('FROM projects p')) {
        return Promise.resolve([
          {
            id: 'project_1',
            name: 'Home',
            revision: 4,
            role: 'OWNER',
            team_id: null,
            allow_client_approval: false,
            deleted_at: null,
          },
        ])
      }
      if (q.includes('FROM construction_guides')) return Promise.resolve(fakeRows)
      return Promise.resolve([])
    }) as never
    app.use('*', async (c, next) => {
      c.set('actor', { id: 'user_1', email: 'u@example.com', name: 'U', sessionId: 's1' } as never)
      await next()
    })
    app.route('/api/v1/projects', buildGuideRoutes({ db } as never))

    const res = await app.request('/api/v1/projects/project_1/build-guide/history')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { guides: Array<{ id: string; modelRevision: number }> }
    expect(body.guides).toHaveLength(1)
    expect(body.guides[0]).toMatchObject({ id: 'guide_1', modelRevision: 4 })
  })
})
