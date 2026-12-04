import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { readConfig } from '../src/config/env'
import { measureSource } from '../src/workers/source-measurements'
import { readSourceText } from '../src/workers/source-text'
import { referenceFloorPlanReports } from '../src/workers/reference-floor-plan-reports'
import { referenceFloorPlanOverlay } from '../src/workers/reference-floor-plan-overlay'
import { runReferenceFloorPlanAnalysis } from '../src/workers/reference-floor-plan-live-run'

if (process.env.LIVE_GEMINI_CONFIRM !== 'yes')
  throw new Error('Set LIVE_GEMINI_CONFIRM=yes after explicitly approving the live reference-plan analysis.')
const config = readConfig({
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL || 'postgres://localhost:5432/erect3d_test',
})
const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = resolve(apiRoot, '../client/tests/fixtures/reference-floor-plan.jpg')
const outputPath = resolve(apiRoot, 'tests/fixtures/reference-floor-plan-validation')
const image = new Uint8Array(await readFile(sourcePath))
const { width, height } = await sharp(image).metadata()
if (!width || !height) throw new Error('Reference plan has no readable image dimensions')
const sourceSha256 = createHash('sha256').update(image).digest('hex')
const [measured, sourceText] = await Promise.all([measureSource(image), readSourceText(image)])
const analysis = await runReferenceFloorPlanAnalysis({
  bytes: image,
  width,
  height,
  measured,
  sourceText,
  config,
})
const reports = referenceFloorPlanReports({
  sourcePath: '../../../../client/tests/fixtures/reference-floor-plan.jpg',
  sourceSha256,
  width,
  height,
  candidates: measured.candidates,
  labels: sourceText.items,
})
const issues = analysis.finalIssues
const generatedModel = { ...reports.generatedModel, status: 'generated', project: analysis.first.project }
const correctedModel = {
  ...reports.correctedModel,
  status: issues.length ? 'incomplete-after-repair' : 'validated',
  project: analysis.final.project,
}
const missingFeatureReport = {
  ...reports.missingFeatureReport,
  status: issues.length ? 'issues-found' : 'passed',
  issues: issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    candidateId: issue.candidateId,
  })),
  missingFeatures: issues.map((issue) => ({ code: issue.code, candidateId: issue.candidateId })),
}
const output: Record<string, unknown> = {
  'feature-overlay.png': await referenceFloorPlanOverlay(
    image,
    width,
    height,
    measured.candidates,
    sourceText.items,
  ),
  'feature-inventory.json': reports.inventory,
  'missing-feature-report.json': missingFeatureReport,
  'uncertainty-report.json': reports.uncertaintyReport,
  'camera-views.json': reports.cameraViews,
  'structural-checks.json': {
    generatedCandidates: analysis.first.proposal.candidates.length,
    sourceFeatures: analysis.sourceFeatures.length,
    interpretedFeatures: analysis.interpretedFeatures.length,
    issuesBeforeRepair: analysis.initialIssues.length,
    issuesAfterRepair: issues.length,
    repairAttempted: analysis.initialIssues.length > 0,
    scale: {
      origin: analysis.scale.origin,
      evidence: analysis.scale.evidence,
      knownMetres: analysis.scale.knownMetres,
    },
  },
  'generated-model.json': generatedModel,
  'final-corrected-model.json': correctedModel,
  'live-analysis.json': { model: config.GEMINI_MODEL_PLAN, passes: analysis.proposals },
}
await mkdir(outputPath, { recursive: true })
const artifacts: Record<string, string> = {}
for (const [name, value] of Object.entries(output)) {
  const bytes = value instanceof Uint8Array ? value : Buffer.from(JSON.stringify(value, null, 2))
  await writeFile(resolve(outputPath, name), bytes)
  artifacts[name] = createHash('sha256').update(bytes).digest('hex')
}
await writeFile(
  resolve(outputPath, 'artifact-index.json'),
  JSON.stringify(
    {
      source: { path: reports.inventory.source.path, sha256: sourceSha256 },
      originalPlanPath: reports.inventory.source.path,
      externalProcessing: { provider: 'configured Gemini', model: config.GEMINI_MODEL_PLAN },
      artifacts,
    },
    null,
    2,
  ),
)
console.log(
  JSON.stringify({ candidates: analysis.first.proposal.candidates.length, issues: issues.length }, null, 2),
)
