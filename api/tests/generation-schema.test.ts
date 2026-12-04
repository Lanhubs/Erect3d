import { expect, test } from 'bun:test'
import { responseSchema } from '../src/modules/ai/response-schema'
import { compactReconstructionSchema } from '../src/modules/ai/compact-reconstruction'
import { intelligenceSchema } from '../src/contracts/analysis'
/**
 * A provider refuses a schema whose constraint state space it cannot serve, and the refusal
 * arrives before the model answers. The generation grammar therefore states the shape and the
 * strict contract states the bounds; the parser still holds every one of them.
 */
const boundKeywords = [
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'minProperties',
  'maxProperties',
  'pattern',
  'format',
  'uniqueItems',
]

function boundPaths(value: unknown, path = '$'): string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => boundPaths(item, `${path}[${index}]`))
  if (!value || typeof value !== 'object') return []
  const found: string[] = []
  for (const [key, item] of Object.entries(value)) {
    if (boundKeywords.includes(key)) found.push(`${path}.${key}`)
    found.push(...boundPaths(item, `${path}.${key}`))
  }
  return found
}

test('the generation grammar carries no bound the provider can refuse', () => {
  const schema = responseSchema('structure') as Record<string, unknown>
  expect(boundPaths(schema)).toEqual([])
})

test('the compact generation grammar keeps only the coordinate range the provider needs', () => {
  const schema = compactReconstructionSchema(0, true)
  const paths = boundPaths(schema)
  // The homogeneous coordinate tuple is the one place a range survives: it tells the model the
  // answer is normalized, and the strict contract holds it anyway.
  expect(paths.length).toBeGreaterThan(0)
  expect(paths.every((path) => path.endsWith('.minimum') || path.endsWith('.maximum'))).toBe(true)
  const tuples = paths.filter((path) => path.endsWith('.minimum'))
  expect(tuples.length).toBeGreaterThan(0)
  for (const path of tuples) expect(path).toContain('.items.')
})

test('the strict contract still refuses a value outside a bound the generation grammar dropped', () => {
  const candidate = {
    id: 'wall-out-of-range',
    kind: 'wall',
    action: 'add',
    points: [
      { x: 0, z: 0 },
      { x: 1.5, z: 0 },
    ],
  }
  const result = intelligenceSchema.safeParse({
    coordinatesVersion: 1,
    coordinateSystem: 'normalized-image-top-left',
    candidates: [candidate],
    warnings: [],
  })
  expect(result.success).toBe(false)
})
