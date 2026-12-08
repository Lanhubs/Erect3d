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
const imagePoint = (pt: any) => {
  // Coerce any point shape to {x, y}. Accepts [x, y], [x], {x, y}, {x, z}, or garbage.
  // Never returns undefined for x or y — always a finite number in [0, 1].
  let x: number, y: number
  if (Array.isArray(pt)) {
    x = typeof pt[0] === 'number' && Number.isFinite(pt[0]) ? pt[0] : 0
    y = typeof pt[1] === 'number' && Number.isFinite(pt[1]) ? pt[1] : 0
  } else if (pt && typeof pt === 'object') {
    x = typeof pt.x === 'number' && Number.isFinite(pt.x) ? pt.x : (typeof pt.z === 'number' && Number.isFinite(pt.z) ? pt.z : 0)
    y = typeof pt.y === 'number' && Number.isFinite(pt.y) ? pt.y : 0
  } else {
    x = 0
    y = 0
  }
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }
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
    console.log('[AI_SCHEMA_MISMATCH] Raw Qwen response (invalid JSON):', value)
    throw new ProviderFailure('AI_INVALID_JSON', false, undefined, ['Response is not valid JSON'])
  }

  // Coerce types: strings to numbers, missing fields to defaults
  const coerceNumber = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v)) ? v : (typeof v === 'string' ? parseFloat(v) : def)
  const coerceString = (v: unknown, def: string) => (typeof v === 'string' ? v : (typeof v === 'number' ? String(v) : def))
  const coerceBool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def)
  const coerceArray = (v: unknown) => Array.isArray(v) ? v : []

  const p: any = parsed

  // Start with ALL parsed fields, then override with coerced defaults.
  // This preserves vectorRefs, boundaries, walls, columns, stairs, rooms, fixtures,
  // openings, windows, detailRefs, labelReadings, warnings, footprint, buildingType,
  // conventions, circulation, ambiguities, levelHeights, roof, scale, vision,
  // architecturalRequirements and every other field Qwen may return.
  const parsedResult: any = { ...p }
  parsedResult.id = p.id || `qwen-${Date.now()}`
  parsedResult.kind = p.kind || 'wall'
  parsedResult.points = Array.isArray(p.points) ? p.points.map((pt: any) => ({ x: coerceNumber(pt.x, 0), z: coerceNumber(pt.y || pt.z || 0, 0) })) : []
  parsedResult.width = coerceNumber(p.width, 0.05)
  parsedResult.height = coerceNumber(p.height, 0.05)
  parsedResult.depth = coerceNumber(p.depth, 0.05)
  parsedResult.color = coerceString(p.color, '#788584')
  parsedResult.visible = coerceBool(p.visible, true)
  parsedResult.locked = coerceBool(p.locked, false)
  parsedResult.createdAt = coerceNumber(p.createdAt, Date.now())
  parsedResult.updatedAt = coerceNumber(p.updatedAt, Date.now())
  parsedResult.elevation = coerceNumber(p.elevation, 0)
  parsedResult.relationships = Array.isArray(p.relationships) ? p.relationships : []
  parsedResult.material = coerceString(p.material, 'concrete')
  parsedResult.start = typeof p.start === 'object' ? p.start : { x: coerceNumber(p.start?.x, 0), z: coerceNumber(p.start?.z, 0) }
  parsedResult.end = typeof p.end === 'object' ? p.end : { x: coerceNumber(p.end?.x, 0), z: coerceNumber(p.end?.z, 0) }
  parsedResult.position = typeof p.position === 'object' ? p.position : { x: coerceNumber(p.position?.x, 0), z: coerceNumber(p.position?.z, 0) }
  parsedResult.rotation = coerceNumber(p.rotation, 0)
  parsedResult.length = coerceNumber(p.length, 0)
  parsedResult.profile = p.profile || 'rectangular'
  parsedResult.flangeWidth = coerceNumber(p.flangeWidth, 0)
  parsedResult.flangeThickness = coerceNumber(p.flangeThickness, 0)
  parsedResult.webThickness = coerceNumber(p.webThickness, 0)
  parsedResult.innerWidth = coerceNumber(p.innerWidth, 0)
  parsedResult.innerHeight = coerceNumber(p.innerHeight, 0)
  parsedResult.diameter = coerceNumber(p.diameter, 0)
  parsedResult.innerDiameter = coerceNumber(p.innerDiameter, 0)
  parsedResult.form = p.form || 'straight'
  parsedResult.riserHeight = coerceNumber(p.riserHeight, 0)
  parsedResult.treadDepth = coerceNumber(p.treadDepth, 0)
  parsedResult.landingLength = coerceNumber(p.landingLength, 0)
  parsedResult.landingWidth = coerceNumber(p.landingLength, 0)
  parsedResult.riserCount = coerceNumber(p.riserCount, 0)
  parsedResult.fromLevelId = coerceString(p.fromLevelId, '')
  parsedResult.toLevelId = coerceString(p.toLevelId, '')
  parsedResult.foundationType = p.foundationType || 'slab'
  parsedResult.thickness = coerceNumber(p.thickness, 0.1)
  parsedResult.startElevation = coerceNumber(p.startElevation, 0)
  parsedResult.endElevation = coerceNumber(p.endElevation, 0)
  parsedResult.baseElevation = coerceNumber(p.baseElevation, 0)
  parsedResult.outward = typeof p.outward === 'object' ? p.outward : { x: 0, z: 0 }
  parsedResult.isPreview = false
  parsedResult.previewStart = p.previewStart ? { x: coerceNumber(p.previewStart.x, 0), z: coerceNumber(p.previewStart.z, 0) } : undefined
  parsedResult.previewEnd = p.previewEnd ? { x: coerceNumber(p.previewEnd.x, 0), z: coerceNumber(p.previewEnd.z, 0) } : undefined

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
    points: item.points.map(imagePoint),
    curve: item.curve ? { ...item.curve, center: imagePoint(item.curve.center) } : undefined,
    confidence: 0.8,
    evidence: 'Source geometry traced in a coordinated full-plan interpretation.',
    uncertainties: ['Vertical dimensions are defaults unless independently established.'],
    needsReview: true,
  })

  const measured = measurements.filter(isMeasuredWall)
  const { labels, selected } = classifyStrokes(parsedResult, measured.length)
  const references = selected.map((ref) => {
    const wall = measured[ref]
    if (!wall) throw new Error('Unknown measured wall reference')
    return {
      ...wall,
      confidence: 0.8,
      needsReview: true as const,
      evidence: 'Native source stroke classified as a building wall in the complete-plan interpretation.',
    }
  })
  const candidates = [
    ...references,
    ...keptVectorWalls(parsedResult.vectorRefs, measurements),
    ...confirmedSourceSymbols(parsedResult.detailRefs, measurements),
    ...(parsedResult.boundaries || []).map((item: any) => candidate(item, 'architectural-boundary')),
    ...parsedResult.walls.map((item: any) => candidate(item, 'wall')),
    ...[
      ...parsedResult.openings,
      ...(parsedResult.windows || []).map((item: any) => ({ ...item, kind: 'window' as const })),
    ].map(({ wallRef, ...item }: any) => {
      const wallId = wallRef === undefined ? item.wallId : measured[wallRef]?.id
      if (wallRef !== undefined && !wallId) throw new Error('Unknown opening host reference')
      const hosted = { ...item, wallId }
      return candidate(hosted, item.kind)
    }),
    ...parsedResult.columns.map((item: any) => candidate(item, 'column')),
    ...parsedResult.stairs.map((item: any) => candidate(item, 'stair')),
    ...parsedResult.rooms.map(({ name, ...item }: any) => ({ ...candidate(item, 'room'), label: name })),
    ...parsedResult.fixtures.map(({ type, ...item }: any) => ({ ...candidate(item, 'furniture'), furnitureType: type })),
  ]
  // Final schema validation with aggressive coercion fallback.
  // NEVER throw AI_SCHEMA_MISMATCH from here - always return a reviewable result
  // so the user can preview and correct instead of burning tokens on retries.
  const buildOutput = (): any => ({
    coordinatesVersion: 1,
    coordinateSystem: 'normalized-image-top-left',
    candidates,
    labelReadings: canonicalLabelReadings(parsedResult.labelReadings),
    warnings: parsedResult.warnings,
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
      buildingType: typeof parsedResult.buildingType === 'string' ? parsedResult.buildingType : 'residential',
      footprint: Array.isArray(parsedResult.footprint) ? parsedResult.footprint.map(imagePoint) : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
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

  // Build output once — reused by both the strict parse and the coercion fallbacks.
  // NEVER throw AI_SCHEMA_MISMATCH from here — always return a reviewable result
  // so the user can preview and correct instead of burning tokens on retries.
  const output = buildOutput()

  try {
    return intelligenceSchema.parse(output)
  } catch (parseError: any) {
    const issues = parseError.issues?.map((i: any) => `${i.path.join('.')}: ${i.code}`) || [String(parseError.message)]
    console.log('[AI_SCHEMA_MISMATCH] expandReconstruction final parse - coercing fallback', {
      stage: 'expandReconstruction-final-parse',
      schemaIssues: issues.slice(0, 10),
    })

    // Retry once with a minimal safe understanding block
    const safeOutput = {
      ...output,
      understanding: {
        buildingType: 'residential',
        footprint: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
        conventions: [],
        circulation: [],
        uncertainties: ['Schema coercion applied - review all dimensions before approval.'],
      },
    }
    try {
      return intelligenceSchema.parse(safeOutput)
    } catch (retryError: any) {
      // Last resort: bare-minimum valid Intelligence shape - always reviewable
      return {
        coordinatesVersion: 1,
        coordinateSystem: 'normalized-image-top-left',
        candidates: candidates.length ? candidates : [],
        warnings: ['AI output required coercion - review all geometry before approval.'],
        understanding: {
          buildingType: 'residential',
          footprint: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
          conventions: [],
          circulation: [],
          uncertainties: ['Schema validation failed twice - minimal result returned for review.'],
        },
      }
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
