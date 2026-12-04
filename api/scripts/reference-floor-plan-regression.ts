import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { measureSource } from '../src/workers/source-measurements'
import { readSourceText } from '../src/workers/source-text'
import { referenceFloorPlanOverlay } from '../src/workers/reference-floor-plan-overlay'
import { referenceFloorPlanReports } from '../src/workers/reference-floor-plan-reports'

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = resolve(apiRoot, '../client/tests/fixtures/reference-floor-plan.jpg')
const outputPath = resolve(apiRoot, 'tests/fixtures/reference-floor-plan-validation')
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function main() {
  const image = new Uint8Array(await readFile(sourcePath))
  const { width, height } = await sharp(image).metadata()
  if (!width || !height) throw new Error('Reference plan has no readable image dimensions')
  const [measured, sourceText] = await Promise.all([measureSource(image), readSourceText(image)])
  const sourceSha256 = sha256(image)
  const reports = referenceFloorPlanReports({
    sourcePath: '../../../../client/tests/fixtures/reference-floor-plan.jpg',
    sourceSha256,
    width,
    height,
    candidates: measured.candidates,
    labels: sourceText.items,
  })
  const requiredLabels = [
    'BATHROOM',
    'BEDROOM 3',
    'CLOSET',
    'KITCHEN',
    'LIVING ROOM',
    'DINING',
    'DECK',
    'MAIN ENTRY',
    'UP',
    'DN',
  ]
  const checks = {
    ocrReady: sourceText.status === 'ready',
    requiredLabels: requiredLabels.map((label) => ({
      label,
      passed: sourceText.items.some((item) => item.text.toUpperCase().includes(label)),
    })),
    stair: {
      detected: measured.candidates.filter((candidate) => candidate.kind === 'stair').length === 1,
      treadCount: measured.candidates.find((candidate) => candidate.kind === 'stair')?.treadCount,
      footprintHasAtLeastFourPoints:
        (measured.candidates.find((candidate) => candidate.kind === 'stair')?.points.length || 0) >= 4,
    },
    allCandidateEvidenceRetained: measured.report.candidateEvidenceOmitted === 0,
  }
  if (
    !checks.ocrReady ||
    checks.requiredLabels.some((check) => !check.passed) ||
    !checks.stair.detected ||
    checks.stair.treadCount !== 9 ||
    !checks.stair.footprintHasAtLeastFourPoints ||
    !checks.allCandidateEvidenceRetained
  )
    throw new Error(
      'Reference floor-plan source checks failed; inspect generated artifacts before visual comparison.',
    )
  const overlay = await referenceFloorPlanOverlay(image, width, height, measured.candidates, sourceText.items)
  const contents: Record<string, Uint8Array> = {
    'feature-overlay.png': overlay,
    'feature-inventory.json': Buffer.from(JSON.stringify(reports.inventory, null, 2)),
    'missing-feature-report.json': Buffer.from(JSON.stringify(reports.missingFeatureReport, null, 2)),
    'uncertainty-report.json': Buffer.from(JSON.stringify(reports.uncertaintyReport, null, 2)),
    'camera-views.json': Buffer.from(JSON.stringify(reports.cameraViews, null, 2)),
    'structural-checks.json': Buffer.from(JSON.stringify(checks, null, 2)),
    'generated-model.json': Buffer.from(JSON.stringify(reports.generatedModel, null, 2)),
    'final-corrected-model.json': Buffer.from(JSON.stringify(reports.correctedModel, null, 2)),
  }
  await mkdir(outputPath, { recursive: true })
  const artifacts: Record<string, string> = {}
  for (const [name, bytes] of Object.entries(contents)) {
    await writeFile(resolve(outputPath, name), bytes)
    artifacts[name] = sha256(bytes)
  }
  await writeFile(
    resolve(outputPath, 'artifact-index.json'),
    JSON.stringify(
      {
        source: { path: reports.inventory.source.path, sha256: sourceSha256 },
        originalPlanPath: reports.inventory.source.path,
        artifacts,
      },
      null,
      2,
    ),
  )
  console.log(`Wrote ${Object.keys(contents).length + 1} repeatable artifacts to ${outputPath}`)
}

await main()
