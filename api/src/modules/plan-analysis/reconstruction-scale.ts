import type { AnalysisInput, Intelligence } from '../../contracts/analysis'
import { inferredScale } from './inferred-scale'
import { anchorRoomScale } from './room-scale'
export function reconstructionScale(
  input: AnalysisInput,
  proposal: Intelligence,
  width: number,
  height: number,
) {
  const result = structuredClone(input)
  let evidence = anchorRoomScale(proposal, width, height).understanding?.scale
  if (input.options.purpose !== 'rebuild' || input.calibration.method === 'manual') return result
  if (evidence) {
    const span = Math.hypot(evidence.b.x - evidence.a.x, evidence.b.y - evidence.a.y)
    const echoedAuto =
      (span >= 0.97 && Math.abs(evidence.knownMetres - input.calibration.knownMetres) <= 0.1) ||
      /provided in context|image width/i.test(evidence.evidence)
    if (echoedAuto) evidence = undefined
  }
  if (!evidence) {
    result.calibration = inferredScale(proposal, width, height) || result.calibration
    return result
  }
  const pixels = Math.hypot((evidence.b.x - evidence.a.x) * width, (evidence.b.y - evidence.a.y) * height)
  const metresPerPixel = evidence.knownMetres / pixels
  if (pixels < 2 || !Number.isFinite(metresPerPixel) || metresPerPixel < 0.00001 || metresPerPixel > 10)
    return result
  result.calibration = {
    a: { x: 0, z: 0 },
    b: { x: pixels, z: 0 },
    knownMetres: evidence.knownMetres,
    metresPerPixel,
    method: 'auto',
    basisPixels: pixels,
  }
  return result
}
