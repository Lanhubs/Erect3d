import { architecturalRequirements } from '../../contracts/architectural-requirements'
import { typology } from '../../contracts/architecture'
import { roomCategory } from '../../contracts/room-categories'
import { windowConstructionSchema } from '../../contracts/opening-construction'
import { z } from 'zod'
import { intelligenceSchema, type Candidate } from '../../contracts/analysis'
import { understandingSchema } from '../../contracts/understanding'
import { furnitureTypes } from '../../../../client/src/furniture/types'
import { visionSchema } from '../../contracts/vision'
import { compactGenerationSchema } from './compact-schema'
import { classifyStrokes, confirmedSourceSymbols } from './stroke-classification'
import { labelReadingWire, canonicalLabelReadings } from './label-wire'
import { isMeasuredWall } from './measurement-reference'
import { ProviderFailure } from './provider'
const coord = z.number().min(0).max(1),
  point = z.tuple([coord, coord]),
  points = z.array(point).min(1).max(1024)
const entity = { id: z.string().min(1).max(160), points }
const curve = z
  .object({
    center: point,
    radius: z.number().positive().max(2),
    startAngle: z.number(),
    endAngle: z.number(),
  })
  .strict()
export const compactReconstruction = z
  .object({
    labelReadings: labelReadingWire.optional(),
    architecturalRequirements: architecturalRequirements.optional(),
    buildingType: typology,
    footprint: points,
    vision: visionSchema.optional(),
    /** The drawing conventions the reading relies on, and the circulation it establishes. */
    conventions: z.array(z.string().max(500)).max(20).optional(),
    circulation: z.array(z.string().max(500)).max(20).optional(),
    /** Storey heights the source or the drawing's own notes establish. */
    levelHeights: understandingSchema.shape.levelHeights,
    /** The roof the footprint and typology imply, before any design proposal. */
    roof: understandingSchema.shape.roofIntent,
    boundaries: z
      .array(z.object({ ...entity, curve: curve.optional() }).strict())
      .max(200)
      .optional(),
    scale: z
      .object({
        a: point,
        b: point,
        knownMetres: z.number().positive().max(10000),
        origin: z.enum(['annotated', 'inferred']),
        evidence: z.string().min(1).max(1000),
      })
      .strict()
      .optional(),
    walls: z
      .array(
        z
          .object({
            ...entity,
            thickness: z.number().positive().max(0.1).optional(),
            wallKind: z.enum(['exterior', 'interior', 'partition']).optional(),
            curve: curve.optional(),
          })
          .strict(),
      )
      .max(1000),
    wallRefs: z.array(z.number().int().nonnegative().max(1999)).max(1000).optional(),
    classification: z.literal('wall-refs-v1').optional(),
    /** The vector walls the reading keeps. A vector wall is addressed by its own id, never a ref. */
    vectorRefs: z.array(z.string().min(1).max(40)).max(600).optional(),
    /** How each open question in the drawing was read, and why. */
    ambiguities: understandingSchema.shape.ambiguities,
    detailRefs: z.array(z.string().min(1).max(160)).max(200).optional(),
    uncertainWallRefs: z.array(z.number().int().nonnegative().max(1999)).max(1000).optional(),
    strokeLabels: z.record(z.string(), z.string().regex(/^[012]*$/)).optional(),
    openings: z
      .array(
        z
          .object({
            ...entity,
            kind: z.enum(['door', 'window', 'passage']),
            wallId: z.string().min(1).optional(),
            wallRef: z.number().int().nonnegative().max(1999).optional(),
            doorStyle: z.enum(['flush', 'panel', 'glazed', 'double', 'sectional']).optional(),
            doorLeafStyle: z.enum(['flush', 'panel', 'glazed']).optional(),
            hinge: z.enum(['left', 'right']).optional(),
            swing: z.enum(['in', 'out']).optional(),
            windowType: z.enum(['fixed', 'casement', 'sliding']).optional(),
            windowConstruction: windowConstructionSchema.optional(),
          })
          .strict(),
      )
      .max(500),
    windows: z
      .array(
        z
          .object({
            ...entity,
            wallId: z.string().min(1).optional(),
            wallRef: z.number().int().nonnegative().max(1999).optional(),
            windowType: z.enum(['fixed', 'casement', 'sliding']).optional(),
            windowConstruction: windowConstructionSchema.optional(),
          })
          .strict(),
      )
      .max(500)
      .optional(),
    rooms: z
      .array(
        z
          .object({
            ...entity,
            name: z.string().max(200),
            roomCategory: roomCategory.optional(),
          })
          .strict(),
      )
      .max(200),
    columns: z
      .array(z.object({ ...entity, columnShape: z.enum(['rectangular', 'circular']).optional() }).strict())
      .max(200),
    stairs: z
      .array(
        z
          .object({
            ...entity,
            stairForm: z.enum(['straight', 'L', 'U']).optional(),
            reverse: z.boolean().optional(),
            treadCount: z.number().int().positive().max(500).optional(),
          })
          .strict(),
      )
      .max(100),
    fixtures: z
      .array(
        z
          .object({
            ...entity,
            type: z.enum(furnitureTypes),
            furnitureRotation: z.number().min(-360).max(360).optional(),
            furnitureVariant: z.string().max(80).optional(),
            heightMetres: z.number().positive().max(10).optional(),
          })
          .strict(),
      )
      .max(200),
    warnings: z.array(z.string().max(1000)).max(40),
  })
  .strict()
const finiteNumber = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : Number.NaN
  }
  return Number.NaN
}
const imagePoint = (pt: any) => {
  // Accept the tuple and object wire forms, including numeric strings, but never
  // clamp or invent coordinates. Canonical per-candidate validation quarantines
  // malformed points without deleting unrelated valid entities.
  const x = Array.isArray(pt) && pt.length === 2 ? pt[0] : pt && typeof pt === 'object' ? pt.x : undefined,
    y = Array.isArray(pt) && pt.length === 2 ? pt[1] : pt && typeof pt === 'object' ? (pt.y ?? pt.z) : undefined
  return { x: finiteNumber(x), y: finiteNumber(y) }
}

/** The vector walls the reading keeps, taken from the exact geometry the drawing stated. */
function keptVectorWalls(refs: string[] | undefined, measurements: Candidate[]): Candidate[] {
  if (!refs?.length) return []
  const wanted = new Set(refs)
  return measurements
    .filter((item) => item.id.startsWith('vx_') && item.kind === 'wall' && wanted.has(item.id))
    .map((item) => ({ ...item, confidence: 0.8, needsReview: true as const }))
}
export function expandReconstruction(value: unknown, measurements: Candidate[] = []) {
  let parsed: any
  try {
    parsed = typeof value === 'string' ? JSON.parse(value) : value
  } catch {
    console.log('[AI_SCHEMA_MISMATCH] Raw Gemini response (invalid JSON):', value)
    throw new ProviderFailure('AI_INVALID_JSON', false, undefined, ['Response is not valid JSON'])
  }

  const coerceArray = (v: unknown) => Array.isArray(v) ? v : []

  const p: any = parsed

  // Start with ALL parsed fields, then override with coerced defaults.
  // This preserves vectorRefs, boundaries, walls, columns, stairs, rooms, fixtures,
  // openings, windows, detailRefs, labelReadings, warnings, footprint, buildingType,
  // conventions, circulation, ambiguities, levelHeights, roof, scale, vision,
  // architecturalRequirements and every other field the provider may return.
  const parsedResult: any = { ...p }
  const numericRefs = (value: unknown) =>
    coerceArray(value)
      .map((item) => (typeof item === 'string' && item.trim() ? Number(item) : item))
      .filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
  parsedResult.wallRefs = numericRefs(p.wallRefs)
  parsedResult.uncertainWallRefs = numericRefs(p.uncertainWallRefs)

  // Ensure arrays exist so .map() never throws on missing fields
  parsedResult.walls = coerceArray(p.walls)
  parsedResult.columns = coerceArray(p.columns)
  parsedResult.stairs = coerceArray(p.stairs)
  parsedResult.rooms = coerceArray(p.rooms)
  parsedResult.fixtures = coerceArray(p.fixtures)
  parsedResult.openings = coerceArray(p.openings)
  parsedResult.windows = coerceArray(p.windows)
  parsedResult.boundaries = coerceArray(p.boundaries)
  parsedResult.vectorRefs = coerceArray(p.vectorRefs)
  parsedResult.detailRefs = coerceArray(p.detailRefs)
  parsedResult.labelReadings = coerceArray(p.labelReadings)
  parsedResult.warnings = coerceArray(p.warnings)

  const candidate = (
    item: z.infer<typeof compactReconstruction>['walls'][number],
    kind: Candidate['kind'],
  ): Candidate => ({
    ...item,
    kind,
    points: Array.isArray(item.points) ? item.points.map(imagePoint) : [],
    curve: item.curve ? { ...item.curve, center: imagePoint(item.curve.center) } : undefined,
    confidence: 0.8,
    evidence: 'Source geometry traced in a coordinated full-plan interpretation.',
    uncertainties: ['Vertical dimensions are defaults unless independently established.'],
    needsReview: true,
  })

  const measured = measurements.filter(isMeasuredWall),
    conversionWarnings: string[] = []
  let labels: string[], selected: number[] = []
  try {
    ;({ labels, selected } = classifyStrokes(parsedResult, measured.length))
  } catch (error) {
    labels = Array.from({ length: measured.length }, () => '2')
    conversionWarnings.push(
      `Measured-stroke classification was incomplete and remains deferred: ${error instanceof Error ? error.message : 'invalid references'}`,
    )
  }
  const references = selected.flatMap((ref) => {
    const wall = measured[ref]
    if (!wall) return []
    return [{
      ...wall,
      confidence: 0.8,
      needsReview: true as const,
      evidence: 'Native source stroke classified as a building wall in the complete-plan interpretation.',
    }]
  })
  let symbols: Candidate[] = []
  try {
    symbols = confirmedSourceSymbols(parsedResult.detailRefs, measurements)
  } catch (error) {
    conversionWarnings.push(
      `A structural-symbol reference was not resolved: ${error instanceof Error ? error.message : 'invalid reference'}`,
    )
  }
  const candidates = [
    ...references,
    ...keptVectorWalls(parsedResult.vectorRefs, measurements),
    ...symbols,
    ...(parsedResult.boundaries || []).map((item: any) => candidate(item, 'architectural-boundary')),
    ...parsedResult.walls.map((item: any) => candidate(item, 'wall')),
    ...[
      ...parsedResult.openings,
      ...(parsedResult.windows || []).map((item: any) => ({ ...item, kind: 'window' as const })),
    ].map(({ wallRef, ...item }: any) => {
      const wallId = wallRef === undefined ? item.wallId : measured[wallRef]?.id
      if (wallRef !== undefined && !wallId)
        conversionWarnings.push(`Opening ${item.id || 'unknown'} has an unresolved host-wall reference.`)
      const hosted = { ...item, wallId }
      return candidate(hosted, item.kind)
    }),
    ...parsedResult.columns.map((item: any) => candidate(item, 'column')),
    ...parsedResult.stairs.map((item: any) => candidate(item, 'stair')),
    ...parsedResult.rooms.map(({ name, ...item }: any) => ({ ...candidate(item, 'room'), label: name })),
    ...parsedResult.fixtures.map(({ type, ...item }: any) => ({ ...candidate(item, 'furniture'), furnitureType: type })),
  ]
  const typologyAliases: Record<string, string> = {
      residential: 'house',
      mansion: 'villa',
      bungalow: 'house',
      commercial: 'office',
    },
    rawTypology = typeof parsedResult.buildingType === 'string' ? parsedResult.buildingType : 'unknown',
    parsedTypology = typology.safeParse(typologyAliases[rawTypology] || rawTypology)
  const buildOutput = (): any => ({
    coordinatesVersion: 1,
    coordinateSystem: 'normalized-image-top-left',
    candidates,
    labelReadings: canonicalLabelReadings(parsedResult.labelReadings),
    warnings: [
      ...coerceArray(parsedResult.warnings).filter((item): item is string => typeof item === 'string'),
      ...conversionWarnings,
    ].slice(0, 40),
    vision: parsedResult.vision,
    architecturalRequirements: parsedResult.architecturalRequirements,
    dispositions: labels.map((label, ref) => {
      const wall = measured[ref]
      if (!wall) return { candidateId: `unknown-${ref}`, decision: 'defer' as const, reason: 'Unable to resolve measured wall reference' }
      return {
        candidateId: wall.id,
        decision: label === '1' ? 'confirm' : label === '0' ? 'reject' : 'defer',
        reason:
          label === '1'
            ? 'Source stroke represents an architectural wall'
            : label === '0'
              ? 'Source stroke is non-wall detail or a duplicate edge'
              : 'Source stroke is ambiguous',
      }
    }),
    understanding: {
      buildingType: parsedTypology.success ? parsedTypology.data : 'unknown',
      footprint: Array.isArray(parsedResult.footprint) ? parsedResult.footprint.map(imagePoint) : [],
      conventions: coerceArray(parsedResult.conventions),
      circulation: coerceArray(parsedResult.circulation),
      uncertainties: coerceArray(parsedResult.warnings).slice(0, 20),
      ...(parsedResult.ambiguities ? { ambiguities: parsedResult.ambiguities } : {}),
      ...(parsedResult.levelHeights ? { levelHeights: parsedResult.levelHeights } : {}),
      ...(parsedResult.roof ? { roofIntent: parsedResult.roof } : {}),
      scale: parsedResult.scale
        ? {
            ...parsedResult.scale,
            origin: /standard|regulation|typical|fiba/i.test(String(parsedResult.scale.evidence || ''))
              ? 'inferred'
              : parsedResult.scale.origin,
            a: imagePoint(parsedResult.scale.a),
            b: imagePoint(parsedResult.scale.b),
          }
        : undefined,
    },
  })

  const output = buildOutput()

  try {
    return intelligenceSchema.parse(output)
  } catch (parseError: any) {
    const issues = parseError.issues?.map((i: any) => `${i.path.join('.')}: ${i.code}`) || [String(parseError.message)]
    console.log('[AI_SCHEMA_MISMATCH] expandReconstruction final parse - salvaging entities', {
      stage: 'expandReconstruction-final-parse',
      schemaIssues: issues.slice(0, 10),
    })
    // validatedPlanResult performs entity-scoped validation and independently
    // drops invalid optional metadata. Do not substitute a full-sheet footprint
    // or erase every candidate because one field is malformed.
    return {
      ...output,
      warnings: [
        ...output.warnings,
        'Some reconstruction fields require review after schema validation.',
      ].slice(0, 40),
    }
  }
}
export function compactMeasurements(items: Candidate[]) {
  // The response references the untouched measurements. Rounding only the numeric
  // prompt removes floating-point noise; erected geometry retains original precision.
  const short = (number: number) => Number(number.toFixed(6))
  return items
    .filter(isMeasuredWall)
    .map((item, ref) => [
      ref,
      ...item.points.flatMap(({ x, y }) => [short(x), short(y)]),
      short(item.thickness || 0),
    ])
}
// Gemini accepts homogeneous numeric arrays; full tuple lengths are checked locally.
export function compactReconstructionSchema(
  _measurementCount?: number,
  withText = false,
): Record<string, unknown> {
  return compactGenerationSchema(z.toJSONSchema(compactReconstruction), withText)
}
