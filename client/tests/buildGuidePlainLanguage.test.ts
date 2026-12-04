import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import { buildEstimate } from '../src/buildGuide/estimate'
import { schedules, wallLabels } from '../src/buildGuide/schedules'
import { takeoff } from '../src/buildGuide/takeoff'
import { exportCsv, exportHtml, exportJson, summaryLine } from '../src/buildGuide/export'
import type { BuildPlan } from '../src/buildGuide/types'

const plan: BuildPlan = {
  version: 1,
  country: 'GH',
  region: 'Ashanti',
  ground: 'slope',
  access: 'good',
  mains: 'none',
  tier: 'premium',
  delivery: 'mixed',
  season: 'wet',
  contingencyPercent: 15,
  allowances: { professionalFeesPercent: 8, permits: 5000 },
  updated: 0,
}

const estimate = () => buildEstimate({ building: fixtureProject().buildings[0], plan })

/** A dash between numbers reads like a minus sign, so the guide never uses one. */
const LONG_DASHES = /[–—]/

test('no user-facing build guide text contains a long dash', () => {
  const html = exportHtml(estimate())
  expect(html).not.toMatch(LONG_DASHES)
  expect(exportCsv(estimate())).not.toMatch(LONG_DASHES)
  expect(exportJson(estimate())).not.toMatch(LONG_DASHES)
  expect(summaryLine(estimate())).not.toMatch(LONG_DASHES)
})

test('the estimate itself carries no long dash in labels, notes or guide text', () => {
  const result = estimate()
  const text = JSON.stringify({ budget: result.budget, guide: result.guide, schedules: result.schedules })
  expect(text).not.toMatch(LONG_DASHES)
})

test('schedules name walls for a person on site, never by internal model id', () => {
  const building = fixtureProject().buildings[0]
  const t = takeoff(building)
  const labels = wallLabels(t)
  const ids = t.walls.map((row) => row.id)
  const tables = schedules(t)
  const text = JSON.stringify(tables)
  for (const id of ids) expect(text).not.toContain(id)
  expect(text).not.toMatch(/ai_[a-z0-9]{6,}/)
  // Every wall still has a human name, and the same name is used in each table.
  expect(labels.get(ids[0])).toBe('Wall 1')
  for (const table of tables) {
    const column = table.columns.findIndex((name) => name === 'Wall' || name === 'Host wall')
    if (column < 0) continue
    for (const row of table.rows) {
      expect(row[column] as string).toMatch(/Wall \d+/)
    }
  }
})

test('there is no per-wall build-up table in the guide', () => {
  const tables = schedules(takeoff(fixtureProject().buildings[0]))
  const labels = tables.map((table) => table.label.toLowerCase())
  expect(labels.some((label) => label.includes('build-up'))).toBe(false)
})
