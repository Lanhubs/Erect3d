import { z } from 'zod'

/** Page coordinates in the same normalized space the interpreter reads images in. */
const normalized = z.number().min(-0.001).max(1.001)
export const vectorPoint = z.object({ x: normalized, y: normalized }).strict()
/** The most points one shape may carry, so a dense drawing cannot bloat the manifest. */
export const maxVectorPoints = 1024
export const vectorPoints = z.array(vectorPoint).min(1).max(maxVectorPoints)

const confidence = z.number().min(0).max(1)
const evidence = z.string().min(1).max(500)

/** The arc a curved wall follows, in the same shape the interpreter reads for a curve. */
export const vectorCurve = z
  .object({
    center: vectorPoint,
    radius: z.number().positive().max(1),
    startAngle: z.number().finite(),
    endAngle: z.number().finite(),
  })
  .strict()

export const vectorWall = z
  .object({
    id: z.string().min(1).max(40),
    case: z.string().min(1).max(8),
    points: vectorPoints,
    /** The wall's width as a share of the page width, the unit the interpreter reads. */
    thickness: z.number().positive().max(1),
    /** The same width in metres, when the drawing's scale is known. */
    thicknessMetres: z.number().positive().max(100).nullable(),
    closed: z.boolean(),
    curve: vectorCurve.optional(),
    evidence,
    confidence,
  })
  .strict()

export const vectorOpening = z
  .object({
    id: z.string().min(1).max(40),
    case: z.string().min(1).max(8),
    kind: z.enum(['door', 'window']),
    wallId: z.string().min(1).max(40),
    at: vectorPoint,
    /** The opening's width as a share of the page width. */
    width: z.number().positive().max(1),
    widthMetres: z.number().positive().max(100).nullable(),
    height: z.number().positive().max(100),
    sill: z.number().nonnegative().max(100),
    axis: z.enum(['x', 'y']),
    evidence,
    confidence,
  })
  .strict()

export const vectorRoom = z
  .object({
    id: z.string().min(1).max(40),
    case: z.string().min(1).max(8),
    name: z.string().max(200).optional(),
    points: vectorPoints,
    evidence,
    confidence,
  })
  .strict()

export const vectorElement = z
  .object({
    id: z.string().min(1).max(40),
    case: z.string().min(1).max(8),
    kind: z.enum(['furniture', 'column', 'stair']),
    points: vectorPoints,
    evidence,
    confidence,
  })
  .strict()

export const vectorText = z
  .object({
    id: z.string().min(1).max(40),
    text: z.string().max(400),
    at: vectorPoint,
    evidence,
  })
  .strict()

export const vectorAmbiguity = z
  .object({
    id: z.string().min(1).max(40),
    question: z.string().min(1).max(500),
    options: z.array(z.string().max(200)).min(1).max(6),
    chosen: z.string().min(1).max(200),
    evidence,
    confidence,
    about: z.array(z.string().max(40)).max(20).optional(),
  })
  .strict()

export const vectorIgnored = z
  .object({
    kind: z.string().min(1).max(80),
    count: z.number().int().nonnegative(),
    evidence,
  })
  .strict()

/** How much of each family the manifest carries, so one drawing cannot bloat the reading. */
export const manifestBounds = {
  walls: 1200,
  openings: 600,
  rooms: 300,
  elements: 500,
  texts: 1000,
  ignored: 200,
  ambiguities: 100,
}

export const vectorManifest = z
  .object({
    version: z.literal(1),
    page: z.number().int().positive(),
    pages: z.number().int().positive(),
    units: z.enum(['mm', 'cm', 'm', 'in', 'ft', 'unknown']),
    unitsOrigin: z.enum(['header', 'inferred', 'annotated']),
    metresPerUnit: z.number().positive().nullable(),
    annotatedScale: z.number().positive().max(100000).nullable(),
    warnings: z.array(z.string().max(200)).max(50),
    walls: z.array(vectorWall).max(manifestBounds.walls),
    openings: z.array(vectorOpening).max(manifestBounds.openings),
    rooms: z.array(vectorRoom).max(manifestBounds.rooms),
    elements: z.array(vectorElement).max(manifestBounds.elements),
    texts: z.array(vectorText).max(manifestBounds.texts),
    ignored: z.array(vectorIgnored).max(manifestBounds.ignored),
    ambiguities: z.array(vectorAmbiguity).max(manifestBounds.ambiguities),
  })
  .strict()

export type VectorWall = z.infer<typeof vectorWall>
export type VectorOpening = z.infer<typeof vectorOpening>
export type VectorRoom = z.infer<typeof vectorRoom>
export type VectorElement = z.infer<typeof vectorElement>
export type VectorText = z.infer<typeof vectorText>
export type VectorIgnored = z.infer<typeof vectorIgnored>
export type VectorManifest = z.infer<typeof vectorManifest>
export type VectorPoint = z.infer<typeof vectorPoint>
