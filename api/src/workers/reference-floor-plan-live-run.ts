import type { AnalysisJob, Intelligence } from '../contracts/analysis'
import type { Config } from '../config/env'
import { GeminiProvider } from '../modules/ai/gemini'
import { analysisPasses } from '../modules/ai/reconcile'
import { buildFinalProposal } from './final-proposal'
import { validateArchitecturalCompleteness } from './architectural-completeness'
import { fixtureProject } from '../../../client/src/domain/fixture'
import { convertProposal } from '../../../client/src/intelligence/convertProposal'
import { planModel } from '../config/ai'

export async function runReferenceFloorPlanAnalysis(input: {
  bytes: Uint8Array
  width: number
  height: number
  measured: Awaited<ReturnType<typeof import('./source-measurements').measureSource>>
  sourceText: Awaited<ReturnType<typeof import('./source-text').readSourceText>>
  config: Config
}) {
  const { bytes, width, height, measured, sourceText, config } = input
  const provider = new GeminiProvider()
  const proposals: Intelligence[] = []
  for (const pass of analysisPasses('full', measured.complex, false, true, true)) {
    console.log(`${pass}: request started`)
    const sourceFeatureInventory = proposals.find(
      (item) => item.sourceFeatureInventory,
    )?.sourceFeatureInventory
    const candidates = [
      ...new Map(
        [...measured.candidates, ...proposals.flatMap((item) => item.candidates)].map((item) => [
          item.id,
          item,
        ]),
      ).values(),
    ].slice(0, 2000)
    const response = await provider.interpret(
      {
        bytes,
        mime: 'image/jpeg',
        width,
        height,
        preprocessedImage: measured.preprocessedImage,
        candidates,
        pass,
        sourceText: sourceText.status === 'unavailable' ? undefined : sourceText,
        model: planModel(config),
        sourceFeatureInventory,
        purpose: 'rebuild',
        engine: 'backend',
        enable_thinking: false,
      },
      AbortSignal.timeout(config.AI_TIMEOUT_MS),
    )
    proposals.push(response.proposal)
    console.log(`${pass}: ${response.proposal.candidates.length} candidates`)
  }

  const reconstruction = proposals.find((item) => item.understanding?.scale)
  if (!reconstruction?.understanding?.scale)
    throw new Error('The model did not establish a source-supported or explicitly inferred scale.')
  const scale = reconstruction.understanding.scale
  const a = { x: scale.a.x * width, z: scale.a.y * height }
  const b = { x: scale.b.x * width, z: scale.b.y * height }
  const pixelSpan = Math.hypot(b.x - a.x, b.z - a.z)
  if (pixelSpan < 2) throw new Error('The model scale anchors are too close to construct a calibrated model.')
  const calibration = {
    a,
    b,
    knownMetres: scale.knownMetres,
    metresPerPixel: scale.knownMetres / pixelSpan,
    method: 'auto' as const,
    basisPixels: pixelSpan,
  }
  const buildProject = async (currentProposals: Intelligence[]) => {
    // convertProposal mutates its project. Each build starts from a clean
    // fixture so the first pass and the repaired pass can be compared honestly.
    const project = fixtureProject('Reference floor-plan reconstruction'),
      building = project.buildings[0],
      level = building.levels[0]
    level.walls = []
    level.doors = []
    level.windows = []
    level.passages = []
    level.rooms = []
    level.slabs = []
    level.columns = []
    level.stairs = []
    level.stairGuides = []
    level.details = []
    level.furniture = []
    delete level.roof
    delete building.roofSections
    level.calibration = calibration
    project.interpretation = {}
    const job: AnalysisJob = {
      sourceAssetId: 'reference-floor-plan',
      sourceId: 'reference-floor-plan',
      levelId: level.id,
      calibration,
      options: {
        mode: 'full',
        complex: measured.complex,
        purpose: 'rebuild',
        engine: 'backend',
        strategy: 'direct',
        designMode: 'faithful',
        cloudConsent: true,
      },
      deterministicCandidates: measured.candidates,
    }
    const proposal = await buildFinalProposal({
      input: job,
      proposals: currentProposals,
      backend: true,
      rebuilding: true,
      asset: { metadata: { width, height } },
      measurements: measured,
      metresPerPixel: calibration.metresPerPixel,
      bytes,
    })
    return {
      proposal,
      project: (() => {
        const { document } = convertProposal(project, job, 'reference-floor-plan-analysis', proposal.candidates, {
          width,
          height,
        })
        return document
      })(),
    }
  }
  const sourceFeatures = proposals.find((item) => item.sourceFeatureInventory)?.sourceFeatureInventory || []
  const interpretedFeatures =
    proposals.find((item) => item.architecturalFeatures)?.architecturalFeatures || []
  const first = await buildProject(proposals)
  const validate = (model: typeof first.project) =>
    validateArchitecturalCompleteness({
      sourceFeatures,
      interpretedFeatures,
      project: model,
      levelId: model.buildings[0].levels[0].id,
      dimensions: { width, height },
    })
  const issues = validate(first.project)
  let final = first
  let finalIssues = issues
  if (issues.length) {
    const repair = await provider.interpret(
      {
        bytes,
        mime: 'image/jpeg',
        width,
        height,
        candidates: first.proposal.candidates,
        pass: 'validated-model-repair',
        model: planModel(config),
        sourceText,
        sourceFeatureInventory: sourceFeatures,
        validationIssues: issues.map((issue) => `${issue.code}: ${issue.message}`),
        purpose: 'rebuild',
        engine: 'backend',
        enable_thinking: false,
      },
      AbortSignal.timeout(config.AI_TIMEOUT_MS),
    )
    proposals.push(repair.proposal)
    final = await buildProject(proposals)
    finalIssues = validate(final.project)
  }
  return {
    proposals,
    scale,
    sourceFeatures,
    interpretedFeatures,
    first,
    final,
    initialIssues: issues,
    finalIssues,
  }
}
