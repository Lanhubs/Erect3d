import type { Database } from '../db/connection'
import type { Config } from '../config/env'
import type { Job } from '../jobs/queue'
import { requireStore, readStored, type ObjectStore } from '../storage/objects'
import {
  ProviderFailure,
  classifyFailure,
  type PlanIntelligenceProvider,
  type IntelligenceResult,
} from '../modules/ai/provider'
import { analysisJob, intelligenceSchema, type Intelligence } from '../contracts/analysis'
import { parse } from '../contracts/http'
import { requireValue, ApiError } from '../security/errors'
import { assertLease } from '../jobs/lease'
import { analysisPasses, reconcile } from '../modules/ai/reconcile'
import { bytesHash } from '../modules/assets/validation'
import { emit } from '../modules/audit/service'
import { prepareAiImage } from './ai-image'
import { sourceDocument, sourceDetails } from './source-document'
import { reconstructionScale } from '../modules/plan-analysis/reconstruction-scale'
import { modelQuality } from '../modules/plan-analysis/quality'
import { validatedReconstruction, inspectReconstruction, type ReconstructionFidelity } from './validated-reconstruction'
import { loadDocument } from '../modules/projects/documents'
import { classifiedMeasurements } from './source-measurements'
import { sourceEnvelope } from './source-envelope'
import { alignOpeningHosts, normalizeSourceOpenings } from './opening-hosts'
import { guardMeasurementAudit } from './measurement-audit'
import { analysisProgress } from './analysis-progress'
import { retainDetailWarning } from '../modules/plan-analysis/detail-regression'
import { readDesignReference } from './design-reference'
import { withPlanContext, readPlanEvidence } from './plan-evidence'
import { reconstructionPlacement } from '../modules/plan-analysis/floor-placement'
import { buildFinalFeatureInventory, clearsPassCandidates, sourceAuditContext } from './feature-audit'
import { buildFinalProposal } from './final-proposal'
import { canRetainCompletedStructure, isOptionalAnalysisPass } from './pass-failure'
import { fastPlanModel } from '../config/ai'
export async function analyze(
  db: Database,
  config: Config,
  store: ObjectStore | undefined,
  provider: PlanIntelligenceProvider | undefined,
  job: Job,
  signal: AbortSignal,
) {
  if (!provider) throw new ProviderFailure('AI_UNAVAILABLE', false)
  const input = parse(analysisJob, job.payload)
  const direct =
    input.options.engine === 'backend' &&
    input.options.purpose === 'rebuild' &&
    input.options.strategy !== 'detailed'
  if (direct)
    signal = AbortSignal.any([signal, AbortSignal.timeout(Math.max(180000, config.AI_TIMEOUT_MS * 2))])
  let stages = analysisPasses(
    input.options.mode,
    input.options.complex,
    input.options.architectureCompletion,
    input.options.engine === 'backend',
    direct,
  )
  await analysisProgress(db, job, 'measure-source', stages)
  const [analysis] = await db`SELECT * FROM analyses WHERE id=${job.id}`
  const [asset] =
    await db`SELECT * FROM assets WHERE id=${input.sourceAssetId} AND project_id=${job.project_id} AND state='ready'`
  requireValue(analysis)
  requireValue(asset)
  const bytes = await readStored(store, asset.object_url, config.MAX_UPLOAD_BYTES)
  if (bytesHash(bytes) !== analysis.source_hash) throw new ProviderFailure('SOURCE_HASH_MISMATCH', false)
  const prepared = await prepareAiImage(bytes)
  const crop = input.options.region ? await prepareAiImage(bytes, input.options.region) : undefined
  const backend = input.options.engine === 'backend',
    rebuilding = input.options.purpose === 'rebuild'
  const designReference = await readDesignReference(
    db,
    requireStore(store),
    job.project_id,
    input,
    config.MAX_UPLOAD_BYTES,
  )
  const measurements = await readPlanEvidence(backend, bytes, input.options.region, db, job, stages, signal)
  const complex = input.options.complex || Boolean(measurements?.complex)
  stages = analysisPasses(input.options.mode, complex, input.options.architectureCompletion, backend, direct)
  if (complex !== input.options.complex)
    await db`UPDATE analyses SET options=${{ ...input.options, complex }}::jsonb WHERE id=${job.id}`
  const document = backend ? await sourceDocument(db, requireStore(store), job.project_id, input) : undefined
  const details = backend
    ? await sourceDetails(bytes, asset.metadata.width, asset.metadata.height, complex, input.options.region, measurements?.candidates)
    : undefined
  const proposals: Intelligence[] = []
  let auditBaseline: Intelligence | undefined
  let reconstructionFailure: ProviderFailure | undefined
  let auditPrepared = false
  const current = backend && rebuilding ? await loadDocument(db, job.project_id) : undefined
  provider = withPlanContext(provider, current?.document, input.levelId, measurements)
  for (const pass of stages) {
    signal.throwIfAborted()
    const auditing = pass.startsWith('native-measurement-audit'),
      featureAudit = pass === 'source-architectural-interpretation',
      clearCandidates = clearsPassCandidates(pass),
      batch = Number(pass.split('-').at(-1)) - 1
    const measured = auditing
      ? measurements?.candidates
          .filter((item) => item.id.startsWith('cv_edge_'))
          .slice(batch * 100, (batch + 1) * 100) || []
      : measurements?.candidates || []
    if (auditing && current && !auditPrepared) {
      auditPrepared = true
      const scale = reconstructionScale(input, proposals[0], asset.metadata.width, asset.metadata.height)
      let base = reconcile(
        classifiedMeasurements(measurements?.candidates || [], proposals, asset.metadata),
        proposals,
        input.options.mode,
        {
          width: asset.metadata.width,
          height: asset.metadata.height,
          metresPerPixel: scale.calibration.metresPerPixel,
        },
      )
      base = alignOpeningHosts(await sourceEnvelope(base, bytes), asset.metadata.width, asset.metadata.height)
      base = await normalizeSourceOpenings(
        base,
        bytes,
        asset.metadata.width,
        asset.metadata.height,
        scale.calibration.metresPerPixel,
      )
      const checked = await validatedReconstruction(
        db,
        config,
        job,
        input,
        current.document,
        base,
        provider,
        {
          ...prepared,
          width: asset.metadata.width,
          height: asset.metadata.height,
          candidates: base.candidates,
          pass: 'validated-model-repair',
          model: analysis.model,
          calibration: scale.calibration,
          purpose: input.options.purpose,
          engine: input.options.engine,
          document,
          details,
        },
        signal,
      )
      if (checked.quality.status !== 'blocked') auditBaseline = checked.proposal
      proposals.splice(0, proposals.length, checked.proposal)
    }
    const [cached] =
      await db`SELECT proposal FROM analysis_passes WHERE analysis_id=${job.id} AND pass=${pass}`
    if (auditing && !cached && !measured.length) {
      const proposal: Intelligence = {
        coordinatesVersion: 1,
        coordinateSystem: 'normalized-image-top-left',
        candidates: [],
        warnings: [],
      }
      await db.begin(async (tx) => {
        await assertLease(tx, job)
        await tx`INSERT INTO analysis_passes(analysis_id,pass,proposal,usage) VALUES (${job.id},${pass},${proposal}::jsonb,${{ skippedEmptyBatch: 1 }}::jsonb) ON CONFLICT DO NOTHING`
      })
      proposals.push(proposal)
      continue
    }
    if (cached) {
      const proposal = parse(intelligenceSchema, cached.proposal)
      if (clearCandidates) {
        proposal.candidates = []
        proposal.dispositions = []
      }
      proposal.candidates = proposal.candidates.map(({ action: _action, ...candidate }) => candidate)
      if (pass !== 'architecture-completion') proposal.designs = []
      proposals.push(auditing ? guardMeasurementAudit(proposal, measured, auditBaseline) : proposal)
      continue
    }
    // Use fast model for simple passes to reduce token consumption and latency
    const fastPasses = [
      'global-understanding',
      'structure',
      'openings',
      'rooms-labels',
      'circulation',
      'consistency',
      'native-measurement-audit',
      'fixtures',
      'furniture-fixtures',
    ]
    const model = fastPasses.some((fp) => pass.startsWith(fp))
      ? fastPlanModel(config)
      : analysis.model
    await analysisProgress(db, job, pass, stages, proposals.map((_, index) => stages[index]).filter(Boolean))
    const callId = await db.begin(async (tx) => {
      await assertLease(tx, job)
      const [call] =
        await tx`INSERT INTO ai_calls(analysis_id,actor_id,model,pass) VALUES (${job.id},${job.actor_id},${model},${pass}) RETURNING id`
      return call.id
    })
    const timeout = AbortSignal.any([
      signal,
      AbortSignal.timeout(
        isOptionalAnalysisPass(pass) ? Math.min(config.AI_TIMEOUT_MS, 180000) : config.AI_TIMEOUT_MS,
      ),
    ])
    const detail = pass.startsWith('detail-') ? details?.[Number(pass.split('-')[1]) - 1] : undefined
    let response: IntelligenceResult, proposal: Intelligence
    console.log('[gemini] interpret START', pass)
    try {
      response = await provider.interpret(
        {
          ...prepared,
          width: asset.metadata.width,
          height: asset.metadata.height,
          candidates: [
            ...new Map(
              [
                ...(pass === 'source-architectural-interpretation'
                  ? []
                  : backend
                    ? measured
                    : input.deterministicCandidates),
                ...proposals.flatMap((item) => item.candidates),
              ].map((item) => [item.id, item]),
            ).values(),
          ].slice(0, 2000),
          pass,
          region: detail?.region || input.options.region,
          model,
          crop: detail || crop,
          calibration: proposals[0]
            ? reconstructionScale(input, proposals[0], asset.metadata.width, asset.metadata.height)
                .calibration
            : input.calibration,
          understanding: proposals.find((item) => item.understanding)?.understanding,
          ...(featureAudit ? sourceAuditContext(proposals) : {}),
          sourceFeatureInventory: proposals.find((item) => item.sourceFeatureInventory)
            ?.sourceFeatureInventory,
          designMode: input.options.designMode,
          designReference: ['global-understanding', 'reconstruct-model'].includes(pass)
            ? designReference
            : undefined,
          currentModel: rebuilding ? [] : input.context?.candidates,
          purpose: input.options.purpose,
          engine: input.options.engine,
          document,
          // Gemini thinking mode stalls the compatible-mode endpoint stream.
          // Disable thinking on every pass so responses complete reliably.
          enable_thinking: false,
          // Direct reconstruction needs native detail evidence as well as the
          // overview and measurements, especially for dense residential plans.
          details:
            direct && ['reconstruct-model', 'source-feature-inventory'].includes(pass)
              ? details
              : detail
                ? details
                : undefined,
        },
        timeout,
      )
      proposal = parse(intelligenceSchema, response.proposal)
      console.log('[gemini] interpret OK', pass, 'candidates:', response.proposal.candidates?.length, 'usage:', JSON.stringify(response.usage))
      if (clearCandidates) {
        proposal.candidates = []
        proposal.dispositions = []
      }
      proposal.candidates = proposal.candidates.map(({ action: _action, ...candidate }) => candidate)
      if (pass !== 'architecture-completion') proposal.designs = []
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? { code: error.status === 422 ? 'AI_SCHEMA_MISMATCH' : error.code }
          : classifyFailure(error)
      await db`UPDATE ai_calls SET failure_code=${failure.code} WHERE id=${callId}`
      // Never throw on AI_SCHEMA_MISMATCH - store a degraded proposal so the user
      // can preview and correct on reload instead of burning tokens on retries.
      if (failure.code === 'AI_SCHEMA_MISMATCH' && !signal.aborted) {
        if (pass === 'reconstruct-model')
          reconstructionFailure = new ProviderFailure('AI_SCHEMA_MISMATCH', false)
        proposal = {
          coordinatesVersion: 1,
          coordinateSystem: 'normalized-image-top-left',
          candidates: [],
          warnings: [
            'AI reconstruction returned a schema mismatch. The floor plan image is preserved - review and add walls manually, or retry reconstruction.',
          ],
        }
        response = { proposal, usage: { degraded: 1 } }
      } else if (!canRetainCompletedStructure(pass, signal)) {
        throw error
      } else {
        proposal = {
          coordinatesVersion: 1,
          coordinateSystem: 'normalized-image-top-left',
          candidates: [],
          warnings: [
            auditing
              ? 'Fine measurements remain unclassified because the additional source audit was unavailable. The completed structure is retained.'
              : `The optional architectural review was unavailable (${failure.code}). The completed structure is retained for preview.`,
          ],
        }
        response = { proposal, usage: { degraded: 1 } }
      }
    }
    await db.begin(async (tx) => {
      await assertLease(tx, job)
      await tx`INSERT INTO analysis_passes(analysis_id,pass,proposal,usage)
        VALUES (${job.id},${pass},${proposal}::jsonb,${response.usage || {}}::jsonb) ON CONFLICT DO NOTHING`
      await tx`UPDATE ai_calls SET usage=${response.usage || {}}::jsonb WHERE id=${callId}`
    })
    console.log('[gemini] pass saved', pass, 'proposals:', proposals.length)
    proposals.push(auditing ? guardMeasurementAudit(proposal, measured, auditBaseline) : proposal)
  }
  const effective = reconstructionScale(input, proposals[0], asset.metadata.width, asset.metadata.height)
  console.log('[gemini] before buildFinalProposal', proposals.length, 'proposals')
  let proposal = await buildFinalProposal({
    input,
    proposals,
    backend,
    rebuilding,
    asset,
    provider,
    model: analysis.model,
    measurements,
    metresPerPixel: effective.calibration.metresPerPixel,
    auditBaseline,
    bytes,
    prepared,
  })
  if (backend && rebuilding && !proposal.candidates.some((item) => item.kind === 'wall')) {
    if (reconstructionFailure) throw reconstructionFailure
    throw new ProviderFailure('AI_NO_STRUCTURE', false)
  }
  let quality = modelQuality(proposal, undefined, undefined, input.calibration.method === 'manual')
  let fidelity: ReconstructionFidelity | undefined
  if (backend && rebuilding && current) {
    await analysisProgress(db, job, 'model-validation', stages, stages)
    if (
      auditBaseline &&
      inspectReconstruction(current.document, input, job.id, proposal, {
        width: asset.metadata.width,
        height: asset.metadata.height,
      }).status === 'blocked'
    ) {
      proposal = {
        ...auditBaseline,
        warnings: [
          ...auditBaseline.warnings,
          'Additional fine measurements could not form a valid model. The validated reconstruction was preserved.',
        ].slice(0, 100),
      }
    }
    const validated = await validatedReconstruction(
      db,
      config,
      job,
      input,
      current.document,
      proposal,
      provider,
      {
        ...prepared,
        width: asset.metadata.width,
        height: asset.metadata.height,
        candidates: proposal.candidates,
        pass: 'validated-model-repair',
        model: analysis.model,
        calibration: effective.calibration,
        purpose: input.options.purpose,
        engine: input.options.engine,
        document,
        details,
      },
      signal,
    )
    console.log('[gemini] validatedReconstruction OK', validated.proposal.candidates?.length)
    proposal = validated.proposal
    quality = validated.quality
    fidelity = validated.fidelity
  }
  if (backend && rebuilding && !proposal.candidates.some((item) => item.kind === 'wall')) {
    if (reconstructionFailure) throw reconstructionFailure
    throw new ProviderFailure('AI_NO_STRUCTURE', false)
  }
  if (current && rebuilding)
    quality = retainDetailWarning(current.document, input, proposal, quality, measurements?.report)
  const inventory = buildFinalFeatureInventory({
    input,
    job,
    current,
    proposal,
    measurements,
    asset,
    metresPerPixel: effective.calibration.metresPerPixel,
    quality,
    proposals,
    contextCandidates: input.context?.candidates,
  })
  const models = await db`SELECT DISTINCT model FROM ai_calls WHERE analysis_id=${job.id} ORDER BY model`,
    reused =
      await db`SELECT pass,usage->>'reusedFromAnalysisId' AS "analysisId" FROM analysis_passes WHERE analysis_id=${job.id} AND usage ? 'reusedFromAnalysisId' ORDER BY pass`,
    [tokenUsage] = await db`SELECT
      COALESCE(SUM(NULLIF(usage->>'promptTokens','')::int),0)::int AS "promptTokens",
      COALESCE(SUM(NULLIF(usage->>'outputTokens','')::int),0)::int AS "outputTokens",
      COALESCE(SUM(NULLIF(usage->>'totalTokens','')::int),0)::int AS "totalTokens"
      FROM ai_calls WHERE analysis_id=${job.id}`
  if (fidelity)
    fidelity.usage = {
      promptTokens: tokenUsage?.promptTokens || 0,
      outputTokens: tokenUsage?.outputTokens || 0,
      totalTokens: tokenUsage?.totalTokens || 0,
      elapsedMs: undefined,
      estimatedCost: undefined,
    }
  const sourceFeatureInventory = proposals.find((item) => item.sourceFeatureInventory)?.sourceFeatureInventory
  const result = {
    proposal,
    quality,
    ...(sourceFeatureInventory ? { sourceFeatureInventory } : {}),
    ...(inventory ? { featureInventory: inventory } : {}),
    ...(fidelity ? { fidelity } : {}),
    calibration: (current
      ? reconstructionPlacement(current.document, input, proposal, asset.metadata).input
      : reconstructionScale(input, proposal, asset.metadata.width, asset.metadata.height)
    ).calibration,
    dimensions: { width: asset.metadata.width, height: asset.metadata.height, orientation: 1 },
    provenance: {
      analysisId: job.id,
      sourceAssetId: input.sourceAssetId,
      sourceHash: analysis.source_hash,
      model: analysis.model,
      models: models.map((row: { model: string }) => row.model),
      promptVersion: analysis.prompt_version,
      schemaVersion: analysis.schema_version,
      options: { ...input.options, complex },
      measurements: measurements?.report,
      imageProcessing: 'original bytes; native lossless detail crops',
      reusedPasses: reused,
    },
  }
  console.log('[gemini] before final db.save', job.id)
  await db.begin(async (tx) => {
    await assertLease(tx, job)
    await tx`UPDATE analyses SET result=${result}::jsonb,status='ready' WHERE id=${job.id} AND status='pending'`
    await emit(tx, job.project_id, 'analysis.ready', { analysisId: job.id })
  })
  console.log('[gemini] analysis complete', job.id)
  return { analysisId: job.id, candidateCount: proposal.candidates.length }
}
