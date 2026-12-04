import { expect, test } from 'bun:test'
import { featureInventoryEntry } from '../../api/src/contracts/feature-inventory'
import { renderedFeatureInventory } from '../src/cloud/renderedFeatureInventory'

const entry = (status: 'generated' | 'detected', generatedEntityIds = ['wall-entity']) =>
  featureInventoryEntry.parse({
    id: `feature-${status}`,
    sourceId: 'source',
    category: 'wall',
    levelId: 'level',
    relatedFeatureIds: [],
    confidence: 1,
    evidence: 'Source wall',
    uncertaintyNotes: [],
    status,
    generatedEntityIds,
  })

test('only generated, visible entities receive rendered status after a render frame', () => {
  const generated = entry('generated'),
    detected = entry('detected'),
    result = renderedFeatureInventory([generated, detected], new Set(['wall-entity']))
  expect(result.map((feature) => feature.status)).toEqual(['rendered', 'detected'])
})

test('features without every generated entity in the rendered model remain unchanged', () => {
  const generated = entry('generated', ['wall-entity', 'opening-entity']),
    result = renderedFeatureInventory([generated], new Set(['wall-entity']))
  expect(result[0]?.status).toBe('generated')
})
