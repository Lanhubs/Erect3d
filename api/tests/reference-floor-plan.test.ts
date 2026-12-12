import { expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import type { AnalysisInput } from '../src/contracts/analysis'
import { measureSource } from '../src/workers/source-measurements'
import { readSourceText } from '../src/workers/source-text'
import { expandReconstruction } from '../src/modules/ai/compact-reconstruction'
import { fixtureProject } from '../../client/src/domain/fixture'
import { convertProposal } from '../../client/src/intelligence/convertProposal'
import { referenceFloorPlanReports } from '../src/workers/reference-floor-plan-reports'

// Source measurement and OCR are image-heavy and can exceed Bun's 5s default
// timeout on slower machines; the assertions themselves are deterministic.
test('the reference floor plan preserves its spaces and an unresolved, editable stair guide', async () => {
  const bytes = new Uint8Array(
    await readFile(new URL('../../client/tests/fixtures/reference-floor-plan.jpg', import.meta.url)),
  )
  const measured = await measureSource(bytes)
  const sourceText = await readSourceText(bytes)
  const stair = measured.candidates.find((candidate) => candidate.kind === 'stair')

  expect(stair).toBeDefined()
  expect(stair!.treadCount).toBe(9)
  expect(stair!.points.length).toBeGreaterThanOrEqual(4)
  expect(stair!.uncertainties).toContain(
    'The destination level and vertical opening are not established by this measurement.',
  )
  expect(sourceText.status).toBe('ready')
  const labels = sourceText.items.map((item) => item.text.toUpperCase())
  for (const label of [
    'BATHROOM',
    'BEDROOM 3',
    'CLOSET',
    'KITCHEN',
    'LIVING ROOM',
    'DINING',
    'DECK',
    'MAIN ENTRY',
  ]) {
    expect(labels.some((text) => text.includes(label))).toBe(true)
  }
  expect(labels.some((text) => text === 'UP')).toBe(true)
  expect(labels.some((text) => text === 'DN')).toBe(true)

  const deckLabel = sourceText.items.find((item) => item.text.toUpperCase() === 'DECK')!
  const deckCenter = {
    x: (deckLabel.bounds.x + deckLabel.bounds.width / 2) * measured.report.width,
    y: (deckLabel.bounds.y + deckLabel.bounds.height / 2) * measured.report.height,
  }
  const nearbyDashedLines = measured.candidates.filter((candidate) => {
    if (!candidate.id.startsWith('cv_dash_')) return false
    const midpoint = candidate.points.reduce(
      (sum, point) => ({
        x: sum.x + point.x / candidate.points.length,
        y: sum.y + point.y / candidate.points.length,
      }),
      { x: 0, y: 0 },
    )
    return (
      Math.hypot(
        midpoint.x * measured.report.width - deckCenter.x,
        midpoint.y * measured.report.height - deckCenter.y,
      ) <
      Math.min(measured.report.width, measured.report.height) * 0.18
    )
  })
  expect(nearbyDashedLines).toHaveLength(0)
  expect(measured.report.candidateEvidenceOmitted).toBe(0)

  const proposal = expandReconstruction(
    {
      buildingType: 'house',
      footprint: [
        [0.1, 0.1],
        [0.9, 0.1],
        [0.9, 0.9],
        [0.1, 0.9],
      ],
      detailRefs: [stair!.id],
      classification: 'wall-refs-v1',
      wallRefs: [],
      uncertainWallRefs: [],
      walls: [],
      openings: [],
      rooms: [],
      columns: [],
      stairs: [],
      fixtures: [],
      warnings: [],
    },
    measured.candidates,
  )

  const expandedStair = proposal.candidates.find((candidate) => candidate.kind === 'stair')!
  expect(expandedStair).toMatchObject({
    id: stair!.id,
    treadCount: stair!.treadCount,
    points: stair!.points,
    uncertainties: stair!.uncertainties,
  })

  const project = fixtureProject()
  const sourceLevel = project.buildings[0].levels[0]
  const input: AnalysisInput = {
    sourceAssetId: 'reference',
    sourceId: 'reference',
    levelId: sourceLevel.id,
    calibration: {
      a: { x: 0, z: 0 },
      b: { x: measured.report.width, z: 0 },
      knownMetres: 19.2,
      metresPerPixel: 0.01,
    },
    options: { mode: 'full', complex: false, purpose: 'interpret', cloudConsent: true },
    deterministicCandidates: [],
  }
  const converted = convertProposal(project, input, 'reference', [expandedStair], {
    width: measured.report.width,
    height: measured.report.height,
  })
  const convertedLevel = converted.document.buildings[0].levels[0]
  expect(convertedLevel.stairGuides).toHaveLength(1)
  expect(convertedLevel.stairGuides![0]).toMatchObject({
    treadCount: stair!.treadCount,
    evidence: stair!.evidence,
  })
  expect(convertedLevel.doors).toHaveLength(sourceLevel.doors.length)
  expect(convertedLevel.stairs || []).toHaveLength(0)

  const reports = referenceFloorPlanReports({
    sourcePath: 'reference-floor-plan.jpg',
    sourceSha256: 'fixture-hash',
    width: measured.report.width,
    height: measured.report.height,
    candidates: measured.candidates,
    labels: sourceText.items,
  })
  expect(reports.missingFeatureReport).toMatchObject({
    status: 'not-run',
    missingFeatures: [],
    note: 'An empty missingFeatures list means not assessed, not complete.',
  })
  expect(reports.generatedModel.status).toBe('not-provided')
  expect(reports.correctedModel.status).toBe('not-provided')
  expect(reports.cameraViews.views.map((view) => view.id)).toEqual([
    'overall-exterior',
    'deck-overhead',
    'upper-right-stair',
    'roof-wall-relationships',
    'interior-spaces',
    'exterior-entrances',
    'multi-level-transitions',
  ])
}, 60000)
