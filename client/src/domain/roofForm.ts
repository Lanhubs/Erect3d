import { defaultRoof, type Roof, type RoofMaterial, type RoofShape } from './types'

export type RoofFormIntent = {
  form: 'flat' | 'gable' | 'hip' | 'mansard' | 'gambrel' | 'shed' | 'pyramid' | 'unknown'
  ridge?: 'long-axis' | 'short-axis' | 'cross' | 'parallel-to-front' | 'unknown'
  pitchDegrees?: number
}
export type RoofFootprint = {
  /** The envelope's extent along x, in metres. */
  width: number
  /** The envelope's extent along z, in metres. */
  depth: number
  /** The envelope turns back on itself, so a single ridge cannot cover it. */
  reentrant: boolean
}
/** Typologies that are built flat; a pitched roof would misdescribe them. */
export const flatTypologies = [
  'office',
  'office-tower',
  'apartment',
  'hotel',
  'mixed-use',
  'mall',
  'school',
  'hospital',
  'public',
  'industrial',
]
type RoofForm = Exclude<RoofFormIntent['form'], 'unknown'>
const shapes: Record<RoofForm, RoofShape> = {
  flat: 'hidden',
  gable: 'gable',
  hip: 'hip',
  mansard: 'mansard',
  gambrel: 'hip',
  shed: 'shed',
  pyramid: 'hip',
}
const pitches: Record<RoofForm, number> = {
  flat: 0,
  gable: 30,
  hip: 24,
  mansard: 32,
  gambrel: 30,
  shed: 18,
  pyramid: 24,
}
const overhangs: Record<RoofForm, number> = {
  flat: 0.35,
  gable: 0.5,
  hip: 0.45,
  mansard: 0.4,
  gambrel: 0.45,
  shed: 0.4,
  pyramid: 0.45,
}
const residential = ['house', 'villa', 'duplex']
/** A long single-storey plan reads as a gabled house; a square or re-entrant plan reads as a hip. */
function suggestedForm(storeys: number, footprint: RoofFootprint): 'gable' | 'hip' {
  if (footprint.reentrant) return 'hip'
  const long = Math.max(footprint.width, footprint.depth),
    short = Math.min(footprint.width, footprint.depth)
  return storeys <= 1 && short > 0 && long / short >= 1.5 ? 'gable' : 'hip'
}
/** The ridge follows the longer axis unless the reading states another direction. */
function ridgeAxis(intent: RoofFormIntent | undefined, footprint: RoofFootprint) {
  const ridge = intent?.ridge
  if (!ridge || ridge === 'unknown' || ridge === 'cross') return undefined
  if (ridge === 'parallel-to-front') return 'x' as const
  const alongX = footprint.width >= footprint.depth
  return ridge === 'long-axis'
    ? alongX
      ? ('x' as const)
      : ('z' as const)
    : alongX
      ? ('z' as const)
      : ('x' as const)
}
function materialFor(typology: string, form: RoofForm): RoofMaterial {
  if (form === 'flat') return 'membrane'
  return residential.includes(typology) ? 'clay-tile' : 'standing-seam'
}
/**
 * The roof a building gets: what the reading stated, else what its footprint and type imply.
 * A flat typology stays flat, and a re-entrant plan is covered by a hip that follows the footprint.
 */
export function suggestRoofForm(input: {
  intent?: RoofFormIntent
  typology: string
  storeys: number
  footprint: RoofFootprint
}): Roof {
  const { intent, typology, storeys, footprint } = input,
    stated = intent && intent.form !== 'unknown' ? intent.form : undefined,
    form: RoofForm =
      stated ?? (flatTypologies.includes(typology) ? 'flat' : suggestedForm(storeys, footprint))
  const roof: Roof = {
    ...defaultRoof,
    shape: shapes[form],
    material: materialFor(typology, form),
    pitch: intent?.pitchDegrees ? Math.min(55, Math.max(10, intent.pitchDegrees)) : pitches[form],
    overhang: overhangs[form],
  }
  const ridge = ridgeAxis(intent, footprint)
  if (ridge) roof.ridgeDirection = ridge
  return roof
}
