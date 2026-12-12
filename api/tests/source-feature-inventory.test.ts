import { expect, spyOn, test } from 'bun:test'
import { architecturalFeatures } from '../src/contracts/architectural-feature-validation'
import {
  assertInventoryCoverage,
  assertPreGenerationInventory,
  compactSourceFeatureInventory,
} from '../src/modules/ai/source-feature-inventory'
import { planRequestContext } from '../src/modules/ai/plan-input'
import { interpretation } from './architectural-feature-fixtures'

function sourceInventory() {
  return architecturalFeatures.parse(
    interpretation().map((feature) => ({
      ...feature,
      modelCoverage: 'not-assessed',
      representedCandidateIds: [],
      representedSystemIds: [],
    })),
  )
}

test('pre-generation inventory records source features without claiming model coverage', () => {
  const inventory = sourceInventory(),
    context = compactSourceFeatureInventory(inventory) || []
  expect(assertPreGenerationInventory(inventory)).toBeUndefined()
  expect(context).toHaveLength(inventory.length)
  expect(context[0]).toMatchObject({
    id: 'room-1',
    category: 'room',
    generationStatus: 'classified',
    confidenceBand: 'high',
  })
  const request = planRequestContext(
    {
      bytes: new Uint8Array(),
      mime: 'image/png',
      width: 1000,
      height: 800,
      candidates: [],
      pass: 'reconstruct-model',
      model: 'test-model',
      sourceFeatureInventory: inventory,
    },
    false,
    false,
  )
  expect(request.sourceFeatureInventory?.[0]).toMatchObject({ id: 'room-1', category: 'room' })
})

test('omitted or unassessed inventory features are reported for review without discarding valid geometry', () => {
  const inventory = sourceInventory(),
    finalFeatures = architecturalFeatures.parse(interpretation()),
    log = spyOn(console, 'log').mockImplementation(() => {})
  try {
    expect(assertInventoryCoverage(inventory, finalFeatures)).toBeUndefined()
    expect(() =>
      assertInventoryCoverage(
        inventory,
        finalFeatures.filter((feature) => feature.id !== 'deck-1'),
      ),
    ).not.toThrow()
    expect(log.mock.calls.some((args) => String(args[1]).includes('omitted source inventory features deck-1'))).toBe(
      true,
    )
    const unassessed = architecturalFeatures.parse(
      finalFeatures.map((feature) => ({ ...feature, modelCoverage: 'not-assessed' })),
    )
    expect(() => assertInventoryCoverage(inventory, unassessed)).not.toThrow()
    expect(log.mock.calls.some((args) => String(args[1]).includes('final model coverage must be assessed'))).toBe(true)
  } finally {
    log.mockRestore()
  }
})
