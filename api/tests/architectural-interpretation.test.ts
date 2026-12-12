import { expect, test } from 'bun:test'
import { architecturalFeatures } from '../src/contracts/architectural-feature-validation'
import { validateArchitecturalInterpretation } from '../src/modules/ai/architectural-interpretation'
import { canopy, candidates, interpretation } from './architectural-feature-fixtures'

test('the structured interpretation validates stairs, overhead systems and outdoor-space relationships', () => {
  const parsed = architecturalFeatures.parse(interpretation()),
    result = validateArchitecturalInterpretation(parsed, candidates(), canopy, []),
    stair = result.find((feature) => feature.id === 'stair-1'),
    overhead = result.find((feature) => feature.id === 'cover-1'),
    deck = result.find((feature) => feature.id === 'deck-1')

  expect(stair && 'stair' in stair ? stair.stair : undefined).toMatchObject({
    treadCount: 8,
    estimatedWidthMetres: 0.9,
    connectionRequirements: ['Confirm the upper destination level.'],
  })
  expect(overhead && 'overhead' in overhead ? overhead.overhead : undefined).toMatchObject({
    relativeFloor: 'above',
    exteriorSpaceFeatureId: 'deck-1',
  })
  expect(deck && 'outdoorSpace' in deck ? deck.outdoorSpace : undefined).toMatchObject({
    columnFeatureIds: ['column-1'],
    canopyAssociationFeatureId: 'cover-1',
  })
})

test('incomplete fields, invalid geometry and contradictory feature links are rejected', () => {
  const complete = architecturalFeatures.parse(interpretation()),
    missingStairField = structuredClone(complete).map((feature) => {
      if (!('stair' in feature)) return feature
      const { connectionRequirements, ...stair } = feature.stair
      void connectionRequirements
      return { ...feature, stair }
    })
  expect(architecturalFeatures.safeParse(missingStairField).success).toBe(false)

  const invalidBounds = structuredClone(complete)
  invalidBounds[0].sourceCoordinates[0] = { x: 1.1, y: 0.1 }
  expect(architecturalFeatures.safeParse(invalidBounds).success).toBe(false)

  const wrongCanopyAssociation = structuredClone(complete)
  const deck = wrongCanopyAssociation.find((feature) => feature.id === 'deck-1')
  if (deck && 'outdoorSpace' in deck) deck.outdoorSpace.canopyAssociationFeatureId = 'room-1'
  expect(architecturalFeatures.safeParse(wrongCanopyAssociation).success).toBe(false)

  const missingCandidate = structuredClone(complete)
  missingCandidate[0].sourceEvidenceIds = ['not-in-source']
  const sanitized = validateArchitecturalInterpretation(missingCandidate, candidates(), canopy),
    room = sanitized.find((feature) => feature.id === 'room-1')!
  expect(room.sourceEvidenceIds).not.toContain('not-in-source')
})

test('model coverage drops incompatible, unknown and unreconciled geometry references', () => {
  const incompatible = structuredClone(interpretation())
  incompatible[0].representedCandidateIds = ['column-candidate']
  const incompatibleResult = validateArchitecturalInterpretation(incompatible, candidates(), canopy),
    incompatibleRoom = incompatibleResult.find((feature) => feature.id === 'room-1')!
  expect(incompatibleRoom.representedCandidateIds).toEqual([])
  expect(incompatibleRoom.modelCoverage).toBe('ambiguous')
  expect(incompatibleRoom.uncertaintyNotes).toContain(
    'Cited geometry did not match this feature; representation is unverified.',
  )

  const unknownSystem = structuredClone(interpretation())
  const overhead = unknownSystem.find((feature) => feature.id === 'cover-1')
  if (overhead && 'overhead' in overhead) overhead.representedSystemIds = ['unknown-system']
  const unknownResult = validateArchitecturalInterpretation(unknownSystem, candidates(), canopy),
    unknownCover = unknownResult.find((feature) => feature.id === 'cover-1')!
  expect(unknownCover.representedSystemIds).toEqual([])
  expect(unknownCover.modelCoverage).toBe('ambiguous')

  const unreconciled = structuredClone(interpretation()),
    unreconciledResult = validateArchitecturalInterpretation(unreconciled, candidates(), canopy, [], {
      candidates: candidates().filter((candidate) => candidate.id !== 'room-candidate'),
      architecturalRequirements: canopy,
    }),
    unreconciledRoom = unreconciledResult.find((feature) => feature.id === 'room-1')!
  expect(unreconciledRoom.representedCandidateIds).toEqual([])
  expect(unreconciledRoom.modelCoverage).toBe('ambiguous')
})
