import type { Candidate } from '../contracts/analysis'

type DashedLine = { x1: number; y1: number; x2: number; y2: number; dashCount: number }
type Point = (x: number, y: number) => { x: number; y: number }
type CandidateBase = Pick<Candidate, 'confidence' | 'evidence' | 'uncertainties' | 'needsReview'>

export function appendDashedCandidates(
  candidates: Candidate[],
  lines: DashedLine[],
  point: Point,
  base: CandidateBase,
) {
  lines.forEach((line, index) =>
    candidates.push({
      ...base,
      id: `cv_dash_${index}`,
      kind: 'unknown',
      label: 'Dashed source line',
      points: [point(line.x1, line.y1), point(line.x2, line.y2)],
      confidence: 0.55,
      evidence: `${line.dashCount} regularly spaced native dash segments; may indicate an overhead, hidden or annotation line`,
      uncertainties: ['Line style is measured; architectural meaning and dimensions require review'],
    }),
  )
}
