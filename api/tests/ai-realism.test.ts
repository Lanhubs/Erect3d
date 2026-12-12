import { expect, test } from 'bun:test'
import { compactReconstructionSchema, expandReconstruction } from '../src/modules/ai/compact-reconstruction'
import { responseSchema } from '../src/modules/ai/response-schema'
import { passInstructions } from '../src/modules/ai/passes'
import { buildingInstructions } from '../src/modules/ai/building-instructions'
import { promptVersion } from '../src/modules/ai/qwen-prompts'
const drawing = {
  buildingType: 'house',
  footprint: [
    [0.1, 0.1],
    [0.9, 0.1],
    [0.9, 0.9],
    [0.1, 0.9],
  ],
  walls: [
    {
      id: 'w1',
      points: [
        [0.1, 0.1],
        [0.9, 0.1],
      ],
      thickness: 0.004,
      wallKind: 'exterior',
    },
  ],
  openings: [],
  rooms: [
    {
      id: 'kitchen',
      name: 'Kitchen',
      roomCategory: 'kitchen',
      points: [
        [0.2, 0.2],
        [0.4, 0.2],
        [0.4, 0.4],
        [0.2, 0.4],
      ],
    },
  ],
  columns: [],
  stairs: [],
  fixtures: [],
  strokeLabels: {},
  warnings: [],
}
test('a compact reading states the storey height and the roof it implies', () => {
  const result = expandReconstruction({
    ...drawing,
    conventions: ['Dimensions are in millimetres on the right-hand chain'],
    circulation: ['Stair against the rear wall serves the upper floor'],
    levelHeights: [
      {
        level: 'Ground floor',
        heightMetres: 2.7,
        origin: 'inferred',
        evidence: 'Ordinary residential storey; no section in the drawing',
      },
    ],
    roof: {
      form: 'gable',
      ridge: 'long-axis',
      pitchDegrees: 30,
      origin: 'inferred',
      evidence: 'Elongated house footprint with no roof plan',
    },
  })
  expect(result.understanding?.levelHeights).toEqual([
    {
      level: 'Ground floor',
      heightMetres: 2.7,
      origin: 'inferred',
      evidence: 'Ordinary residential storey; no section in the drawing',
    },
  ])
  expect(result.understanding?.roofIntent).toMatchObject({ form: 'gable', ridge: 'long-axis' })
  expect(result.understanding?.conventions).toHaveLength(1)
  expect(result.understanding?.circulation).toHaveLength(1)
})
test('a reading without those statements leaves the understanding open', () => {
  const result = expandReconstruction(drawing)
  expect(result.understanding?.levelHeights).toBeUndefined()
  expect(result.understanding?.roofIntent).toBeUndefined()
  expect(result.understanding?.conventions).toEqual([])
  expect(result.understanding?.circulation).toEqual([])
})
test('a residential room keeps its function and a sports floor keeps its own value', () => {
  const result = expandReconstruction(drawing)
  expect(result.candidates.find((item) => item.id === 'kitchen')?.roomCategory).toBe('kitchen')
  const court = expandReconstruction({
    ...drawing,
    rooms: [{ ...drawing.rooms[0], roomCategory: 'basketball-court' }],
  })
  expect(court.candidates.find((item) => item.id === 'kitchen')?.roomCategory).toBe('basketball-court')
})
test('the model grammar carries the realism fields without a tuple', () => {
  const schema = compactReconstructionSchema() as any
  expect(schema.properties.levelHeights).toBeDefined()
  expect(schema.properties.roof).toBeDefined()
  expect(schema.properties.roof.properties.form.enum).toContain('gable')
  expect(schema.properties.roof.properties.ridge.enum).toContain('long-axis')
  expect(JSON.stringify(schema)).not.toContain('prefixItems')
  expect(schema.required).not.toContain('levelHeights')
})
test('the understanding pass may report a storey height and a roof', () => {
  const schema = responseSchema('global-understanding') as any
  expect(schema.properties.understanding.properties.levelHeights).toBeDefined()
  expect(schema.properties.understanding.properties.roofIntent).toBeDefined()
})
test('the instructions ask for a buildable building, and every inference is labelled', () => {
  const grammar = buildingInstructions + passInstructions['reconstruct-model']
  for (const rule of [
    'levelHeights',
    'ridge direction',
    'exterior wall reads thicker than an interior partition',
    'clear width',
    'roomCategory',
    'origin=inferred',
  ])
    expect(grammar).toContain(rule)
  expect(passInstructions['global-understanding']).toContain('understanding.roofIntent')
  expect(passInstructions['architecture-completion']).toContain('understanding.roofIntent')
  expect(promptVersion).toBe(2)
})
