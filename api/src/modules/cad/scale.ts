import type { CadUnit } from './types'
import { unitMetres, unitsFromHeader } from './units'

export type UnitsOrigin = 'header' | 'inferred' | 'annotated'

export type ScaleReading = {
  /** The unit the drawing declares, which is what the raster has always reported. */
  units: CadUnit
  /** Which statement the accepted scale rests on. */
  unitsOrigin: UnitsOrigin
  metresPerUnit: number | null
  annotatedScale: number | null
  warnings: string[]
}

export type ScaleEvidence = {
  header: Record<string, unknown>
  texts: string[]
  /** Wall thicknesses the drawing states itself, in drawing units. */
  wallThicknesses: number[]
  /** Opening widths the drawing states itself, in drawing units. */
  openingWidths: number[]
  /** The plan's longer extent in drawing units. */
  extent: number
}

const ladder: { unit: Exclude<CadUnit, 'unknown'>; metres: number }[] = [
  { unit: 'mm', metres: 0.001 },
  { unit: 'cm', metres: 0.01 },
  { unit: 'm', metres: 1 },
  { unit: 'in', metres: 0.0254 },
  { unit: 'ft', metres: 0.3048 },
]

const minimumWalls = 8,
  minimumOpenings = 3
const wallRange = [0.09, 0.45],
  openingRange = [0.55, 1.4]

const median = (values: number[]) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** The ratio of a stated scale, as in 1:100 or 1/100. */
export function annotatedRatio(texts: string[]): number | null {
  for (const text of texts) {
    const match = /1\s*[:/]\s*(\d{1,5})/.exec(text)
    if (match) {
      const ratio = Number(match[1])
      if (Number.isFinite(ratio) && ratio >= 1 && ratio <= 100000) return ratio
    }
  }
  return null
}

/**
 * The unit that makes the drawing's own walls and openings the right size. Only a result that
 * every measurement agrees on is accepted, so a drawing is never given a silent scale.
 */
export function inferUnit(evidence: ScaleEvidence) {
  if (evidence.wallThicknesses.length < minimumWalls) return null
  if (evidence.openingWidths.length < minimumOpenings) return null
  const thickness = median(evidence.wallThicknesses)
  const opening = median(evidence.openingWidths)
  if (!thickness || !opening) return null
  const fits = ladder.filter(({ metres }) => {
    const wall = thickness * metres,
      gap = opening * metres
    return wall >= wallRange[0] && wall <= wallRange[1] && gap >= openingRange[0] && gap <= openingRange[1]
  })
  if (!fits.length) return null
  if (fits.length > 1) {
    const scored = fits
      .map((candidate) => ({ candidate, error: Math.abs(opening * candidate.metres - 0.9) }))
      .sort((a, b) => a.error - b.error)
    if (scored[0].error - scored[1].error < 1e-9) return null
    return { unit: scored[0].candidate.unit, metres: scored[0].candidate.metres }
  }
  return { unit: fits[0].unit, metres: fits[0].metres }
}

/** The long sides of the sheets a drawing is plausibly plotted on, in metres. */
const paperSizes = [0.2794, 0.297, 0.3556, 0.42, 0.4318, 0.594, 0.841, 1.189]

/** The size the longer side of a floor plan may have in reality, in metres. */
const planRange = [3, 60]

/**
 * A stated scale turns the drawing into a plot: the ratio says how much smaller the sheet is than
 * the building, so the unit follows from how big the building is. A reading is accepted only when
 * the building could be a floor plan and the plot could sit on a sheet, and only when one unit
 * fills its sheet decisively — a reading that could go either way is left open rather than guessed.
 */
function plottedUnit(extent: number, ratio: number) {
  const scored = ladder
    .map(({ unit, metres }) => {
      const real = extent * metres,
        paper = real / ratio
      if (real < planRange[0] || real > planRange[1] || paper > paperSizes[paperSizes.length - 1])
        return { unit, metres, fill: -1 }
      const sheet = paperSizes.find((size) => size >= paper) ?? paperSizes[0]
      return { unit, metres, fill: paper / sheet }
    })
    .sort((one, other) => other.fill - one.fill)
  const best = scored[0]
  if (best.fill < 0) return null
  const runnerUp = scored[1]?.fill ?? -1
  if (runnerUp >= 0 && best.fill - runnerUp < 0.05) return null
  return { unit: best.unit, metres: best.metres }
}

/** The scale the drawing supports, and the statement it rests on. */
export function resolveScale(evidence: ScaleEvidence): ScaleReading {
  const declared = unitsFromHeader(evidence.header),
    declaredMetres = unitMetres(declared)
  const ratio = annotatedRatio(evidence.texts)
  const inferred = inferUnit(evidence)
  const warnings: string[] = []

  if (declared !== 'unknown' && declaredMetres) {
    if (inferred && Math.abs(Math.log10(declaredMetres / inferred.metres)) >= 0.5) {
      // The header disagrees with the drawing by about a decade, so the drawing wins.
      warnings.push('units-header-mismatch')
      return {
        units: inferred.unit,
        unitsOrigin: 'inferred',
        metresPerUnit: inferred.metres,
        annotatedScale: ratio,
        warnings,
      }
    }
    return {
      units: declared,
      unitsOrigin: 'header',
      metresPerUnit: declaredMetres,
      annotatedScale: ratio,
      warnings,
    }
  }

  if (ratio !== null) {
    const plotted = plottedUnit(evidence.extent, ratio)
    if (plotted && (!inferred || inferred.unit === plotted.unit)) {
      return {
        units: 'unknown',
        unitsOrigin: 'annotated',
        metresPerUnit: plotted.metres,
        annotatedScale: ratio,
        warnings,
      }
    }
    if (inferred) {
      if (plotted && plotted.unit !== inferred.unit) warnings.push('annotated-scale-mismatch')
      return {
        units: 'unknown',
        unitsOrigin: 'inferred',
        metresPerUnit: inferred.metres,
        annotatedScale: ratio,
        warnings,
      }
    }
    warnings.push('annotated-scale-only')
    return {
      units: 'unknown',
      unitsOrigin: 'annotated',
      metresPerUnit: null,
      annotatedScale: ratio,
      warnings,
    }
  }

  if (inferred)
    return {
      units: inferred.unit,
      unitsOrigin: 'inferred',
      metresPerUnit: inferred.metres,
      annotatedScale: null,
      warnings,
    }

  warnings.push('units-unknown')
  return {
    units: 'unknown',
    unitsOrigin: 'inferred',
    metresPerUnit: null,
    annotatedScale: null,
    warnings,
  }
}
