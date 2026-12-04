import type { Roof } from '../domain/types'
import type { RoofBounds } from './roof'

/** The roof build-up used by the surface, soffit, fascia and wall closure. */
export const ROOF_THICKNESS = 0.09
/** A 45 mm fascia board, not a 120 mm corner-hiding strip. */
export const FASCIA_THICKNESS = 0.045
const slopeOf = (roof: Roof) => Math.tan((roof.pitch * Math.PI) / 180)

/**
 * Height of the roof surface at the expanded eave. At the supporting wall line
 * the surface is one roof thickness above the wall top, so its soffit seats on
 * the wall instead of floating at an arbitrary offset.
 */
export function roofEaveHeight(bounds: RoofBounds, roof: Roof) {
  const base = bounds.top + (roof.elevationOffset || 0) + ROOF_THICKNESS,
    overhang = Math.max(0, roof.overhang),
    pitch = slopeOf(roof),
    spanX = bounds.maxX - bounds.minX + 2 * overhang,
    spanZ = bounds.maxZ - bounds.minZ + 2 * overhang
  if (roof.shape === 'shed') {
    const alongSlope = roof.ridgeDirection === 'z' || (roof.ridgeDirection !== 'x' && spanX <= spanZ),
      span = alongSlope ? spanX : spanZ,
      rise = Math.min(span * pitch, 3.8),
      slope = span > 0 ? rise / span : 0
    // A negative shed pitch reverses which supporting side is the low eave.
    return base - Math.min(0, rise) - overhang * Math.abs(slope)
  }
  if (roof.shape === 'mansard') {
    const inset = Math.min(spanX, spanZ) * 0.18,
      rise = Math.min(inset * pitch * 1.6, 3.8)
    return base - overhang * (inset > 0 ? rise / inset : 0)
  }
  // The central valley crosses both gable-end wall lines. Its soffit must
  // seat on them; the higher outer edges are closed down to the wall top.
  if (roof.shape === 'butterfly') return base
  if (roof.shape === 'hidden' || roof.shape === 'terrace' || roof.shape === 'arena-vault') return base
  return base - overhang * pitch
}
