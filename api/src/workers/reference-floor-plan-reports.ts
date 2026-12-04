import type { Candidate } from '../contracts/analysis'
import type { SourceLabel } from '../contracts/source-text'

export function referenceFloorPlanReports(input: {
  sourcePath: string
  sourceSha256: string
  width: number
  height: number
  candidates: Candidate[]
  labels: SourceLabel[]
}) {
  const { sourcePath, sourceSha256, width, height, candidates, labels } = input
  const stair = candidates.find((candidate) => candidate.kind === 'stair')
  const deckLabel = labels.find((item) => item.text.trim().toUpperCase() === 'DECK')
  const findLabel = (pattern: RegExp) => labels.find((item) => pattern.test(item.text))
  const measurements = candidates.map((candidate) => ({
    id: candidate.id,
    category: 'measured-geometry',
    measuredKind: candidate.kind,
    confidence: candidate.confidence,
    sourcePoints: candidate.points,
    treadCount: candidate.treadCount,
    status: 'needs-review',
    evidence: candidate.evidence,
    uncertaintyNotes: candidate.uncertainties,
  }))
  const cameraViews = [
    { id: 'overall-exterior', targetSourceEvidenceId: null, offsetInModelSpans: [0.82, 0.68, 1] },
    {
      id: 'deck-overhead',
      targetSourceEvidenceId: deckLabel?.id || null,
      offsetInModelSpans: [0.5, 0.35, 1],
    },
    {
      id: 'upper-right-stair',
      targetSourceEvidenceId: stair?.id || findLabel(/^UP$/i)?.id || null,
      offsetInModelSpans: [0.8, 0.55, 0.8],
    },
    {
      id: 'roof-wall-relationships',
      targetSourceEvidenceId: null,
      offsetInModelSpans: [0.62, 0.69, 0.65],
    },
    {
      id: 'interior-spaces',
      targetSourceEvidenceId: findLabel(/LIVING ROOM/i)?.id || null,
      offsetInModelSpans: [0.5, 0.35, 0.65],
    },
    {
      id: 'exterior-entrances',
      targetSourceEvidenceId: findLabel(/MAIN ENTRY/i)?.id || null,
      offsetInModelSpans: [-0.5, 0.25, 0.65],
    },
    {
      id: 'multi-level-transitions',
      targetSourceEvidenceId: findLabel(/^UP$/i)?.id || null,
      offsetInModelSpans: [0.7, 0.65, 0.7],
    },
  ].map((view) => ({
    ...view,
    positionRule: 'target model-space feature center plus offsetInModelSpans multiplied by model bounds span',
    requiresGeneratedModel: true,
  }))
  return {
    inventory: {
      source: { path: sourcePath, sha256: sourceSha256, width, height },
      interpretationStatus: 'evidence-only',
      note: 'OCR labels and computer-vision measurements are not validated architectural features.',
      labels: labels.map((item) => ({
        id: item.id,
        category: 'source-label',
        text: item.text,
        confidence: item.confidence,
        sourceBounds: item.bounds,
        status: 'detected',
        evidence: 'Recognized by bundled local OCR; semantic role remains source evidence.',
      })),
      measurements,
    },
    missingFeatureReport: {
      status: 'not-run',
      sourceSha256,
      issues: [
        {
          code: 'MODEL_INPUT_REQUIRED',
          message:
            'No generated 3D project or final corrected project was supplied. Feature-to-model completeness checks cannot be claimed.',
        },
      ],
      missingFeatures: [],
      note: 'An empty missingFeatures list means not assessed, not complete.',
    },
    uncertaintyReport: {
      sourceSha256,
      confidencePolicy: 'Raw source scores are retained; no uncalibrated numeric threshold is applied.',
      unresolved: [
        ...(stair
          ? [
              {
                sourceEvidenceId: stair.id,
                kind: 'stair',
                measuredTreadCount: stair.treadCount,
                sourcePoints: stair.points,
                uncertainties: stair.uncertainties,
              },
            ]
          : []),
        ...candidates
          .filter((candidate) => candidate.id.startsWith('cv_dash_'))
          .map((candidate) => ({
            sourceEvidenceId: candidate.id,
            kind: 'dashed-line',
            sourcePoints: candidate.points,
            uncertainties: candidate.uncertainties,
          })),
        {
          sourceEvidenceId: 'generated-model',
          kind: 'model-validation',
          uncertainties: [
            'No generated model or corrected model was supplied for visual or structural comparison.',
          ],
        },
      ],
      lowConfidenceLabels: labels.map((item) => ({
        sourceEvidenceId: item.id,
        text: item.text,
        rawConfidence: item.confidence,
        sourceBounds: item.bounds,
      })),
    },
    cameraViews: {
      sourceSha256,
      cameraPositions: 'Model-space positions are derived by the fixed rule in each view.',
      views: cameraViews,
    },
    generatedModel: {
      status: 'not-provided',
      sourceSha256,
      project: null,
      note: 'No AI or user-generated project was used to avoid fabricating geometry.',
    },
    correctedModel: {
      status: 'not-provided',
      sourceSha256,
      project: null,
      note: 'A final corrected model requires a generated model and evidence-backed corrections.',
    },
  }
}
