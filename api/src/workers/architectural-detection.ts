import { execFile } from 'child_process'
import { promisify } from 'util'
import { writeFileSync, existsSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { readConfig } from '../config/env'
import type { Candidate } from '../contracts/analysis'

const PYTHON = readConfig().PYTHON_PATH || 'python'
const SCRIPT_DIR = join(tmpdir(), 'erect3d-ml')
const DETECT_SCRIPT = join(SCRIPT_DIR, 'detect.py')

const DETECT_PY = `
import sys, json, base64, io
from PIL import Image
from ultralytics import YOLO

model = YOLO('yolov8n.pt')

def run(image_path, conf=0.25):
    img = Image.open(image_path)
    results = model(img, conf=conf, verbose=False)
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
                    'x': x1 / img.width,
                    'y': y1 / img.height,
                    'width': (x2 - x1) / img.width,
                    'height': (y2 - y1) / img.height,
                }
            })
    print(json.dumps(out))

if __name__ == '__main__':
    conf = float(sys.argv[2]) if len(sys.argv) > 2 else 0.25
    run(sys.argv[1], conf)
`

if (!existsSync(SCRIPT_DIR)) mkdirSync(SCRIPT_DIR, { recursive: true })
if (!existsSync(DETECT_SCRIPT)) writeFileSync(DETECT_SCRIPT, DETECT_PY)

const execFileAsync = promisify(execFile)

export type DetectItem = {
  class: string
  confidence: number
  bounds: { x: number; y: number; width: number; height: number }
}

export type DetectResult = {
  items: DetectItem[]
}

/**
 * Map YOLO class names to Erect3D furnitureType values.
 */
export const CLASS_TO_FURNITURE: Record<string, string> = {
  'chair': 'dining-chair',
  'dining table': 'dining-table',
  'couch': 'sofa',
  'bed': 'bed',
  'potted plant': 'storage-cabinet',
  'vase': 'unknown',
  'clock': 'unknown',
}

export function detectToCandidates(
  items: DetectItem[],
  sourceId: string,
  analysisId: string,
): Candidate[] {
  return items
    .filter((item) => item.confidence >= 0.3)
    .map((item, index) => {
      const { x, y, width, height } = item.bounds
      const furnitureType = CLASS_TO_FURNITURE[item.class] || 'unknown'
      return {
        id: `detect_${index}`,
        kind: 'furniture',
        points: [
          { x, y },
          { x: x + width, y },
          { x: x + width, y: y + height },
          { x, y: y + height },
        ],
        furnitureType,
        confidence: item.confidence,
        origin: 'detected',
        needsReview: true,
        evidence: `YOLO detection: ${item.class} (${(item.confidence * 100).toFixed(0)}%)`,
        uncertainties: [
          `Object detection classified this as '${item.class}'; verify against source.`,
        ],
      }
    })
}

/**
 * Run YOLO object detection on the source image to detect architectural
 * symbols and objects (doors, windows, furniture, fixtures).
 */
export async function runDetect(
  bytes: Uint8Array,
  conf = 0.25,
): Promise<DetectResult> {
  const imagePath = join(SCRIPT_DIR, `detect_${Date.now()}.png`)
  writeFileSync(imagePath, bytes)
  try {
    const { stdout } = await execFileAsync(PYTHON, [DETECT_SCRIPT, imagePath, String(conf)], {
      maxBuffer: 50 * 1024 * 1024,
      timeout: 120000,
    })
    const items: DetectItem[] = JSON.parse(stdout.trim())
    return { items }
  } finally {
    try { require('fs').unlinkSync(imagePath) } catch {}
  }
}
