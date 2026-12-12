import { expect, test } from 'bun:test'
import { analysisPasses } from '../src/modules/ai/passes'
import { reconcile } from '../src/modules/ai/reconcile'
import type { Intelligence } from '../src/contracts/analysis'

test('complex direct reconstruction establishes the feature inventory before geometry', () => {
  expect(analysisPasses('full', true, false, true, true)).toEqual([
    'source-feature-inventory',
    'reconstruct-model',
    'source-architectural-interpretation',
  ])
  expect(analysisPasses('full', false, false, true, true)).toEqual([
    'reconstruct-model',
    'source-architectural-interpretation',
  ])
})

test('reconciliation preserves the pre-generation feature inventory', () => {
  const sourceFeatureInventory = [{ id: 'sf_room_1', category: 'room' }] as any
  const proposals: Intelligence[] = [
    {
      coordinatesVersion: 1,
      coordinateSystem: 'normalized-image-top-left',
      candidates: [],
      warnings: [],
      sourceFeatureInventory,
    },
  ]
  const result = reconcile([], proposals, 'structure')
  expect(result.sourceFeatureInventory).toEqual(sourceFeatureInventory)
})
