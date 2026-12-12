import { expect, test } from 'bun:test'
import { isReusableAnalysisPass } from '../src/modules/plan-analysis/pass-reuse'

const wallProposal = {
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  candidates: [{ id: 'wall-1', kind: 'wall' }],
  warnings: [],
}

test('reuses a reconstruct-model pass only when it contains required wall geometry', () => {
  expect(isReusableAnalysisPass('reconstruct-model', wallProposal)).toBe(true)
  expect(
    isReusableAnalysisPass('reconstruct-model', {
      ...wallProposal,
      candidates: [{ id: 'room-1', kind: 'room' }],
    }),
  ).toBe(false)
})

test('does not reuse degraded or historically unmarked empty reconstruct-model passes', () => {
  expect(
    isReusableAnalysisPass('reconstruct-model', {
      ...wallProposal,
      candidates: [],
      warnings: ['AI reconstruction required schema coercion — review all geometry before approval.'],
    }),
  ).toBe(false)
  expect(isReusableAnalysisPass('reconstruct-model', { ...wallProposal, candidates: [] })).toBe(false)
  expect(isReusableAnalysisPass('reconstruct-model', { warnings: [] })).toBe(false)
  expect(isReusableAnalysisPass('reconstruct-model', null)).toBe(false)
})

test('retains appropriate empty auxiliary passes and excludes validated repair passes', () => {
  const emptyProposal = { ...wallProposal, candidates: [] }
  expect(isReusableAnalysisPass('global-understanding', emptyProposal)).toBe(true)
  expect(isReusableAnalysisPass('model-repair', emptyProposal)).toBe(true)
  expect(isReusableAnalysisPass('validated-model-repair', wallProposal)).toBe(false)
  expect(isReusableAnalysisPass('validated-model-repair-2', wallProposal)).toBe(false)
})
