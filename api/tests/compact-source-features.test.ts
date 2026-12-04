import { expect, test } from 'bun:test'
import { compactSourceFeatures } from '../src/modules/ai/compact-source-features'

test('compact source hints retain opening and dashed evidence within a bounded spatial sample', () => {
  const items = Array.from({ length: 600 }, (_, index) => ({
    id: `cv_feature_${index}`,
    kind: 'unknown' as const,
    points: [
      { x: index / 600, y: 0.1 },
      { x: index / 600, y: 0.2 },
    ],
    confidence: 0.5,
    evidence: index === 599 ? 'Measured thin swing line' : 'Measured thin axis line',
    uncertainties: [],
    needsReview: true as const,
  }))
  const dashed = Array.from({ length: 80 }, (_, index) => ({
      ...items[index],
      id: `cv_dash_${index}`,
      evidence: 'Regular native dashed source line',
    })),
    source = [...items, ...dashed],
    before = JSON.stringify(source),
    hints = compactSourceFeatures(source)
  expect(hints).toHaveLength(256)
  expect(hints[0][0]).toBe('cv_feature_599')
  expect(Number(hints.at(-1)![1])).toBeGreaterThan(0.98)
  expect(hints.find((item) => item[0] === 'cv_dash_0')?.at(-1)).toBe('dashed-line')
  expect(JSON.stringify(source)).toBe(before)
})
