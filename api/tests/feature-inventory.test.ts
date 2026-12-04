import { expect, test } from 'bun:test'
import { buildFeatureInventory, featureInventoryIssues } from '../src/workers/feature-inventory'
import { boundary, projectWithGeneratedCanopy, proposal } from './feature-inventory-fixtures'

test('a source-associated generated canopy resolves the deck coverage question', () => {
  const { project, levelId } = projectWithGeneratedCanopy(),
    inventory = buildFeatureInventory({
      measured: [boundary],
      proposal: proposal(true),
      sourceId: 'source',
      levelId,
      buildingId: project.buildings[0].id,
      buildingName: project.buildings[0].name,
      levelName: project.buildings[0].levels[0].name,
      dimensions: { width: 1000, height: 800 },
      generatedProject: project,
      modelValidated: true,
    })

  expect(inventory.find((entry) => entry.id === 'deck-canopy')).toMatchObject({
    status: 'generated',
    buildingId: project.buildings[0].id,
    levelName: project.buildings[0].levels[0].name,
    relatedFeatureIds: ['deck-boundary'],
    generatedEntityIds: ['generated-canopy'],
  })
  expect(inventory.find((entry) => entry.id === 'deck-label')).toMatchObject({
    category: 'source-label',
    status: 'generated',
    relatedFeatureIds: ['deck-boundary'],
  })
  expect(featureInventoryIssues(inventory)).toEqual([])
  const spatialOnly = inventory.map((entry) =>
    entry.id === 'deck-label' || entry.id === 'deck-canopy'
      ? { ...entry, relatedFeatureIds: [] }
      : entry,
  )
  expect(featureInventoryIssues(spatialOnly)).toEqual([])
})

test('a deck label without an associated overhead system asks before inferring a cover', () => {
  const inventory = buildFeatureInventory({
    measured: [boundary],
    proposal: proposal(false),
    sourceId: 'source',
    levelId: 'level',
    dimensions: { width: 1000, height: 800 },
    modelValidated: true,
  })
  const issue = featureInventoryIssues(inventory).find((item) =>
    item.message.includes('Confirm whether the Deck is covered or uncovered'),
  )
  expect(issue).toMatchObject({ severity: 'warning', candidateId: 'deck-label' })
})

test('a measured source feature omitted from interpretation remains detected', () => {
  const incomplete = proposal(false)
  incomplete.candidates = []
  const inventory = buildFeatureInventory({
    measured: [boundary],
    proposal: incomplete,
    sourceId: 'source',
    levelId: 'level',
    dimensions: { width: 1000, height: 800 },
    modelValidated: false,
  })
  expect(inventory.find((entry) => entry.id === boundary.id)).toMatchObject({
    status: 'detected',
    candidateId: boundary.id,
  })
})
