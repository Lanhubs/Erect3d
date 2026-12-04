import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildEstimate } from '../src/buildGuide/estimate'
import type { BuildPlan } from '../src/buildGuide/types'
import { createSampleLibrary } from '../src/domain/sampleLibrary'
import { BuildGuideGuideView } from '../src/features/buildGuide/BuildGuideGuideView'

const plan = (over: Partial<BuildPlan> = {}): BuildPlan => ({
  version: 1,
  country: 'NG',
  ground: 'flat',
  access: 'good',
  mains: 'connected',
  tier: 'standard',
  delivery: 'owner',
  season: 'dry',
  contingencyPercent: 10,
  updated: 0,
  ...over,
})

test('all 8 construction guide stages reflect actual model quantities and mark assumptions explicitly', () => {
  const apartment = createSampleLibrary().find((s) => s.id === 'apartment')!.project.buildings[0]
  const est = buildEstimate({
    building: apartment,
    plan: plan({ ground: 'slope', access: 'poor', season: 'wet', mains: 'none' }),
  })
  expect(est.guide).toHaveLength(8)
  const expectedIds = [
    'before',
    'substructure',
    'superstructure',
    'roof',
    'openings',
    'services',
    'finishes',
    'external',
  ]
  expect(est.guide.map((p) => p.id)).toEqual(expectedIds)
  for (const phase of est.guide) {
    expect(phase.verified?.length).toBeGreaterThan(0)
    expect(phase.assumed?.length).toBeGreaterThan(0)
  }

  const superStage = est.guide.find((p) => p.id === 'superstructure')!
  expect(superStage.verified!.join(' ')).toContain('stair')
  expect(superStage.tasks.some((t) => t.text.includes('3 levels'))).toBe(true)

  const servicesStage = est.guide.find((p) => p.id === 'services')!
  expect(servicesStage.tasks.some((t) => t.text.toLowerCase().includes('borehole'))).toBe(true)

  const html = renderToStaticMarkup(<BuildGuideGuideView estimate={est} view="guide" />)
  expect(html).toContain('Verified from model:')
  expect(html).toContain('Assumed norms:')
})
