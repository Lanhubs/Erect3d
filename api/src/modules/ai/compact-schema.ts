import { architecturalWireSchema } from './architectural-wire'

/**
 * A provider's constraint solver has a finite state space, and a schema carrying every bound and
 * format can exceed it: the request is then refused before the model answers. The generation
 * grammar therefore states the shape, and the strict contract states the bounds. The parser still
 * holds every one of them, so a value outside a bound is rejected there and nowhere else.
 */
export const generationOnlyKeys = new Set([
  '$schema',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'pattern',
  'default',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'format',
  'uniqueItems',
  'minProperties',
  'maxProperties',
])

// Gemini accepts homogeneous numeric arrays; full tuple lengths are checked locally.
export function compactGenerationSchema(
  schema: Record<string, unknown>,
  withText = false,
): Record<string, unknown> {
  const simplify = (value: any): any => {
    if (Array.isArray(value)) return value.map(simplify)
    if (!value || typeof value !== 'object') return value
    // Gemini accepts homogeneous numeric arrays; full tuple lengths are checked locally. The
    // coordinate tuple keeps its range: it is the one bound that tells the model the answer is
    // normalized, and the strict contract holds it as well.
    if (value.prefixItems) return { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 } }
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !generationOnlyKeys.has(key))
        .map(([key, item]) => [
          key === 'const' ? 'enum' : key === 'oneOf' ? 'anyOf' : key,
          key === 'const' ? [item] : simplify(item),
        ]),
    )
  }
  const result = simplify(schema)
  result.properties.architecturalRequirements = architecturalWireSchema(
    result.properties.architecturalRequirements,
  )
  // New requests must establish an annotated or explicitly inferred reference.
  // The parser still accepts historical cached responses without this field.
  result.required = [
    ...new Set([...result.required, 'scale', 'architecturalRequirements', 'boundaries', 'windows']),
  ]
  result.properties.openings.items.properties.kind.enum = ['door', 'passage']
  delete result.properties.vision
  delete result.properties.strokeLabels
  result.required = [
    ...new Set([
      ...result.required.filter((key: string) => key !== 'strokeLabels'),
      'classification',
      'wallRefs',
      'uncertainWallRefs',
    ]),
  ]
  result.properties.wallRefs.description =
    'Every native measurement confirmed as a building wall. Other measurements are non-walls unless listed in uncertainWallRefs. Use exact numeric refs, never candidate IDs; use [] with zero measurements.'
  if (withText) result.required.push('labelReadings')
  return result
}
