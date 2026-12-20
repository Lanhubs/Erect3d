import { execFile } from 'child_process'
import { promisify } from 'util'
import { writeFileSync, existsSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { readConfig } from '../config/env'
import type { SourceText } from '../contracts/source-text'
import type { LabelReading } from '../contracts/source-text'

const PYTHON = readConfig().PYTHON_PATH || 'python'
const SCRIPT_DIR = join(tmpdir(), 'erect3d-ml')
const OCR_SCRIPT = join(SCRIPT_DIR, 'ocr.py')

const OCR_PY = `
import sys, json, base64, io
from PIL import Image
import easyocr

reader = easyocr.Reader(['en'], gpu=False, verbose=False)

def run(image_path):
    results = reader.readtext(image_path)
    out = []
    import os
    img = Image.open(image_path)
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
    print(json.dumps(out))

if __name__ == '__main__':
    run(sys.argv[1])
`

if (!existsSync(SCRIPT_DIR)) mkdirSync(SCRIPT_DIR, { recursive: true })
if (!existsSync(OCR_SCRIPT)) writeFileSync(OCR_SCRIPT, OCR_PY)

const execFileAsync = promisify(execFile)

export type OcrItem = {
  text: string
  confidence: number
  bounds: { x: number; y: number; width: number; height: number }
}

export type OcrResult = {
  items: OcrItem[]
}

/**
 * Run OCR on the source image to extract room names, dimensions and
 * annotations. Results are returned in full-image normalised coordinates.
 */
export async function runOcr(bytes: Uint8Array): Promise<OcrResult> {
  const imagePath = join(SCRIPT_DIR, `ocr_${Date.now()}.png`)
  writeFileSync(imagePath, bytes)
  try {
    const { stdout } = await execFileAsync(PYTHON, [OCR_SCRIPT, imagePath], {
      maxBuffer: 50 * 1024 * 1024,
      timeout: 120000,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    })
    const items: OcrItem[] = JSON.parse(stdout.trim())
    return { items }
  } finally {
    try { require('fs').unlinkSync(imagePath) } catch {}
  }
}

/**
 * Convert OCR items to SourceText entries for the analysis pipeline.
 */
export function ocrToSourceText(
  items: OcrItem[],
  sourceId: string,
): SourceText {
  return {
    version: 1,
    status: items.length > 0 ? 'ready' : 'partial',
    engine: 'tesseract-local',
    items: items.map((item, index) => ({
      id: `ocr_${index}`,
      text: item.text,
      confidence: item.confidence,
      bounds: item.bounds,
    })),
    warnings: [],
  }
}

/**
 * Convert OCR items to label readings for feature association.
 */
export function ocrToLabelReadings(items: OcrItem[]): LabelReading[] {
  return items.map((item, index) => ({
    sourceId: 'ocr',
    role: 'annotation' as const,
    reading: item.text,
    candidateIds: [],
    reason: `OCR detected text '${item.text}' with ${(item.confidence * 100).toFixed(0)}% confidence`,
  }))
}
