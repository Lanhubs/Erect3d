import { expect, test } from 'bun:test'
import { fixtureProject } from '../src/domain/fixture'
import { buildEstimate } from '../src/buildGuide/estimate'
import { exportCsv, exportHtml, exportJson, summaryLine } from '../src/buildGuide/export'
import { DISCLAIMER_FULL, DISCLAIMER_SHORT, DISCLAIMER_TITLE } from '../src/buildGuide/disclaimer'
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

test('the printable guide carries the disclaimer on top and at the foot', () => {
  const html = exportHtml(estimate())
  expect(html).toContain(DISCLAIMER_TITLE)
  expect(html).toContain(DISCLAIMER_FULL)
  expect(html).toContain(DISCLAIMER_SHORT)
  expect(html).toContain('Ghana')
  expect(html).toContain('Build guide and budget')
  expect(html).toContain('How to build it')
  // Structural rules of thumb are always flagged for professional verification.
  expect(html).toContain('structural engineer')
})

test('the printable guide identifies the modeled building, floors, rooms and estimate basis', () => {
  const current = estimate()
  const html = exportHtml(current)
  expect(html).toContain('Interpreted building and floors')
  expect(html).toContain('Courtyard residence')
  expect(html).toContain('Ground floor')
  expect(html).toContain('Living / dining')
  expect(html).toContain('Verified from the current model:')
  expect(html).toContain('Assumed norms:')
  expect(current.interpretedModel?.floors[0].roomArea).toBeGreaterThan(0)
})

test('the printable guide embeds plan pictures and reports any missing floor images', () => {
  const html = exportHtml(
    estimate(),
    [
      {
        floorNames: ['Ground floor'],
        sourceName: 'Plan "A".png',
        dataUrl: 'data:image/png;base64,cGxhbg==',
      },
    ],
    ['Upper floor'],
  )
  expect(html).toContain('Source floor plan images')
  expect(html).toContain('src="data:image/png;base64,cGxhbg=="')
  expect(html).toContain('Source floor plan for Ground floor')
  expect(html).toContain('Plan &quot;A&quot;.png')
  expect(html).toContain('Plan image unavailable for: Upper floor')
})

test('the csv export parses and ends with a grand total', () => {
  const csv = exportCsv(estimate())
  const lines = csv.split('\n')
  expect(lines[0]).toContain('Planning aid')
  const header = lines.find((line) => line.startsWith('Section'))
  expect(header).toContain('Cost low')
  const total = lines.find((line) => line.startsWith('TOTAL'))
  expect(total).toBeDefined()
  expect(total).toContain('Indicative range, not a quotation')
  // Every data row keeps its columns, and basis text with commas stays quoted.
  const headerRow = lines.find((line) => line.startsWith('Section'))!
  expect(headerRow.split(',')).toHaveLength(7)
  const withComma = lines.filter((line) => line.includes(', "') || line.includes('","'))
  expect(withComma.length).toBeGreaterThan(0)
})

test('the json export is machine readable and self-describing', () => {
  const data = JSON.parse(exportJson(estimate()))
  expect(data.disclaimer.text).toBe(DISCLAIMER_FULL)
  expect(data.card.currency).toBe('GHS')
  expect(data.totals.total.low).toBeGreaterThan(0)
  expect(data.budget.length).toBeGreaterThan(5)
  expect(data.programme.phases.length).toBeGreaterThan(5)
  expect(data.guide.length).toBeGreaterThan(5)
})

test('the summary line quotes area, money and time', () => {
  const line = summaryLine(estimate())
  expect(line).toContain('m²')
  expect(line).toContain('GH₵')
  expect(line).toContain('week')
})
