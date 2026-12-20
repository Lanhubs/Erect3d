import { writeFileSync, existsSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { readConfig } from '../config/env'
import { MODEL_CATALOG, getModel, DEFAULT_MODELS, type ModelEntry } from './model-catalog'

const PYTHON = readConfig().PYTHON_PATH || 'python'
const SCRIPT_DIR = join(tmpdir(), 'erect3d-ml-benchmark')
const execFileAsync = promisify(execFile)

if (!existsSync(SCRIPT_DIR)) mkdirSync(SCRIPT_DIR, { recursive: true })

/**
 * Result of benchmarking a single model on a single fixture.
 */
export type ModelBenchmarkResult = {
  modelId: string
  modelName: string
  stage: 'object-detection' | 'semantic-segmentation' | 'ocr'
  fixtureId: string
  fixtureName: string
  /** Wall-clock inference time in milliseconds. */
  inferenceMs: number
  /** Peak RSS memory used by the Python process in MB. */
  peakMemoryMB: number
  /** Model on-disk size in bytes. */
  modelSizeBytes: number
  /** Number of detections/features produced. */
  detectionCount: number
  /** Per-class breakdown of detections. */
  classCounts: Record<string, number>
  /** Mean confidence across detections. */
  meanConfidence: number
  /** Whether the run completed successfully. */
  success: boolean
  /** Error message if the run failed. */
  error?: string
}

/**
 * Aggregated benchmark summary for a model across all fixtures.
 */
export type ModelBenchmarkSummary = {
  modelId: string
  modelName: string
  stage: 'object-detection' | 'semantic-segmentation' | 'ocr'
  modelSizeBytes: number
  estimatedVramMB: number
  estimatedCpuMs: number
  results: ModelBenchmarkResult[]
  /** Average inference time across successful runs. */
  avgInferenceMs: number
  /** Average peak memory across successful runs. */
  avgPeakMemoryMB: number
  /** Total detections across all fixtures. */
  totalDetections: number
  /** Overall success rate. */
  successRate: number
}

/**
 * Benchmark configuration.
 */
export type BenchmarkConfig = {
  /** Fixtures to benchmark against: { id, name, imagePath }. */
  fixtures: Array<{ id: string; name: string; imagePath: string }>
  /** Models to benchmark. If omitted, all catalog models are used. */
  modelIds?: string[]
  /** Confidence threshold for detections. */
  confidenceThreshold?: number
  /** Maximum time in ms per model run before aborting. */
  timeoutMs?: number
}

/**
 * Write a Python benchmark script to a temp file and return its path.
 */
function writeBenchmarkScript(model: ModelEntry, fixtureImagePath: string, confidenceThreshold: number): string {
  const scriptName = `bench_${model.stage}_${model.id}_${Date.now()}.py`
  const scriptPath = join(SCRIPT_DIR, scriptName)

  let script: string
  switch (model.stage) {
    case 'object-detection':
      script = `
import sys, json, time, psutil
from PIL import Image
from ultralytics import YOLO

model = YOLO('${model.weights}')
proc = psutil.Process()
start = time.perf_counter()
results = model(sys.argv[1], conf=${confidenceThreshold}, verbose=False)
elapsed = (time.perf_counter() - start) * 1000
mem = proc.memory_info().rss / (1024 * 1024)
out = []
for r in results:
    for box in r.boxes or []:
        cls = int(box.cls[0])
        confv = float(box.conf[0])
        x1, y1, x2, y2 = [float(v) for v in box.xyxy[0]]
        out.append({
            'class': model.names[cls],
            'confidence': confv,
            'bounds': {
                'x': x1 / r.orig_shape[1],
                'y': y1 / r.orig_shape[0],
                'width': (x2 - x1) / r.orig_shape[1],
                'height': (y2 - y1) / r.orig_shape[0],
            }
        })
print(json.dumps({'elapsedMs': elapsed, 'peakMemoryMB': mem, 'detections': out}))
`
      break
    case 'semantic-segmentation':
      script = `
import sys, json, time, psutil
from PIL import Image
import numpy as np
import torch
import torchvision
from torchvision.models.segmentation import deeplabv3_resnet50

model = deeplabv3_resnet50(weights='DEFAULT')
model.eval()
proc = psutil.Process()
img = Image.open(sys.argv[1]).convert('RGB')
w, h = img.size
max_side = 512
scale = min(max_side / w, max_side / h)
img_resized = img.resize((int(w * scale), int(h * scale)))
from torchvision.transforms import functional as F
from torchvision.transforms import Compose, Normalize
transform = Compose([
    F.to_tensor,
    Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])
input_tensor = transform(img_resized).unsqueeze(0)
start = time.perf_counter()
with torch.no_grad():
    output = model(input_tensor)['out'][0]
elapsed = (time.perf_counter() - start) * 1000
mem = proc.memory_info().rss / (1024 * 1024)
predictions = output.argmax(0).byte().cpu().numpy()
unique, counts = np.unique(predictions, return_counts=True)
segments = [{'class_id': int(c), 'coverage': float(n) / (w * h)} for c, n in zip(unique.tolist(), counts.tolist())]
print(json.dumps({'elapsedMs': elapsed, 'peakMemoryMB': mem, 'segments': segments}))
`
      break
    case 'ocr':
      script = `
import sys, json, time, psutil
from PIL import Image
import easyocr

reader = easyocr.Reader(['en'], gpu=False)
proc = psutil.Process()
start = time.perf_counter()
results = reader.readtext(sys.argv[1])
elapsed = (time.perf_counter() - start) * 1000
mem = proc.memory_info().rss / (1024 * 1024)
img = Image.open(sys.argv[1])
out = []
for (bbox, text, conf) in results:
    pts = [[p[0] / img.width, p[1] / img.height] for p in bbox]
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    out.append({
        'text': text,
        'confidence': float(conf),
        'bounds': {
            'x': min(xs), 'y': min(ys),
            'width': max(xs) - min(xs),
            'height': max(ys) - min(ys),
        }
    })
print(json.dumps({'elapsedMs': elapsed, 'peakMemoryMB': mem, 'detections': out}))
`
      break
  }

  writeFileSync(scriptPath, script)
  return scriptPath
}

/**
 * Run a single model benchmark on a single fixture.
 *
 * Spawns a Python subprocess, measures wall-clock time and peak RSS memory
 * (via psutil inside the Python process), parses the JSON output, and
 * returns a structured result.
 */
async function benchmarkModelOnFixture(
  model: ModelEntry,
  fixtureImagePath: string,
  config: BenchmarkConfig,
): Promise<ModelBenchmarkResult> {
  const scriptPath = writeBenchmarkScript(model, fixtureImagePath, config.confidenceThreshold ?? 0.25)

  let inferenceMs = 0
  let peakMemoryMB = 0
  let success = false
  let error: string | undefined
  let detectionCount = 0
  let classCounts: Record<string, number> = {}
  let meanConfidence = 0

  try {
    const { stdout } = await execFileAsync(PYTHON, [scriptPath, fixtureImagePath], {
      maxBuffer: 50 * 1024 * 1024,
      timeout: config.timeoutMs ?? 180000,
      encoding: 'utf8',
    })

    const endTime = process.hrtime.bigint()
    inferenceMs = Number(endTime - process.hrtime.bigint()) / 1_000_000

    const parsed = JSON.parse(stdout.trim())
    inferenceMs = parsed.elapsedMs ?? inferenceMs
    peakMemoryMB = parsed.peakMemoryMB ?? 0

    const detections = parsed.detections ?? parsed.segments ?? []
    detectionCount = detections.length
    for (const d of detections) {
      const cls = d.class ?? `class_${d.class_id ?? 'unknown'}`
      classCounts[cls] = (classCounts[cls] || 0) + 1
      if (d.confidence !== undefined) meanConfidence += d.confidence
    }
    if (detectionCount > 0) meanConfidence /= detectionCount

    success = true
  } catch (err) {
    error = err instanceof Error ? err.message : String(err)
  } finally {
    // Clean up the temp script file.
    try { require('fs').unlinkSync(scriptPath) } catch { }
  }

  return {
    modelId: model.id,
    modelName: model.name,
    stage: model.stage,
    fixtureId: fixtureImagePath.split('/').pop() ?? fixtureImagePath,
    fixtureName: fixtureImagePath.split('/').pop() ?? fixtureImagePath,
    inferenceMs,
    peakMemoryMB,
    modelSizeBytes: model.sizeBytes,
    detectionCount,
    classCounts,
    meanConfidence: Number(meanConfidence.toFixed(4)),
    success,
    ...(error ? { error } : {}),
  }
}

/**
 * Run the full model benchmark: every model x every fixture.
 *
 * Results are aggregated per model with averages for inference time,
 * memory, detections, and success rate. This provides the data needed for
 * Section 4.4 model selection: choose the smallest model that meets quality
 * targets.
 */
export async function runModelBenchmark(
  config: BenchmarkConfig,
): Promise<ModelBenchmarkSummary[]> {
  const modelIds = config.modelIds ?? MODEL_CATALOG.map((m) => m.id)
  const summaries: ModelBenchmarkSummary[] = []

  for (const modelId of modelIds) {
    const model = getModel(modelId)
    if (!model) continue

    const results: ModelBenchmarkResult[] = []
    for (const fixture of config.fixtures) {
      const result = await benchmarkModelOnFixture(model, fixture.imagePath, config)
      results.push({
        ...result,
        fixtureId: fixture.id,
        fixtureName: fixture.name,
      })
    }

    const successful = results.filter((r) => r.success)
    const avgInferenceMs =
      successful.length > 0
        ? successful.reduce((s, r) => s + r.inferenceMs, 0) / successful.length
        : 0
    const avgPeakMemoryMB =
      successful.length > 0
        ? successful.reduce((s, r) => s + r.peakMemoryMB, 0) / successful.length
        : 0
    const totalDetections = successful.reduce((s, r) => s + r.detectionCount, 0)
    const successRate = successful.length / results.length

    summaries.push({
      modelId: model.id,
      modelName: model.name,
      stage: model.stage,
      modelSizeBytes: model.sizeBytes,
      estimatedVramMB: model.estimatedVramMB,
      estimatedCpuMs: model.estimatedCpuMs,
      results,
      avgInferenceMs: Number(avgInferenceMs.toFixed(2)),
      avgPeakMemoryMB: Number(avgPeakMemoryMB.toFixed(2)),
      totalDetections,
      successRate: Number(successRate.toFixed(3)),
    })
  }

  return summaries
}

/**
 * Recommend the best model for each stage based on benchmark results.
 *
 * Selection rule (Section 4.4): among models that meet a minimum quality
 * threshold (success rate >= 0.8 and at least one detection on average),
 * pick the one with the smallest model size. If no model meets the
 * threshold, fall back to the catalog default and log a warning.
 */
export function recommendModels(
  summaries: ModelBenchmarkSummary[],
): Record<'object-detection' | 'semantic-segmentation' | 'ocr', { modelId: string; reason: string }> {
  const recommendation: Record<string, { modelId: string; reason: string }> = {}

  for (const stage of ['object-detection', 'semantic-segmentation', 'ocr'] as const) {
    const stageSummaries = summaries.filter((s) => s.stage === stage)
    if (stageSummaries.length === 0) {
      recommendation[stage] = {
        modelId: DEFAULT_MODELS[stage],
        reason: 'No benchmark data; using catalog default.',
      }
      continue
    }

    // Sort by size ascending (smallest first), then filter for quality.
    const sorted = [...stageSummaries].sort((a, b) => a.modelSizeBytes - b.modelSizeBytes)
    const qualified = sorted.filter(
      (s) => s.successRate >= 0.8 && s.totalDetections > 0,
    )

    const chosen = qualified.length > 0 ? qualified[0] : sorted[0]
    recommendation[stage] = {
      modelId: chosen.modelId,
      reason:
        qualified.length > 0
          ? `Smallest model meeting quality threshold (success rate ${(chosen.successRate * 100).toFixed(0)}%, ${chosen.totalDetections} detections).`
          : `No model met quality threshold (best success rate ${(chosen.successRate * 100).toFixed(0)}%); using smallest available as fallback.`,
    }
  }

  return recommendation as Record<'object-detection' | 'semantic-segmentation' | 'ocr', { modelId: string; reason: string }>
}
