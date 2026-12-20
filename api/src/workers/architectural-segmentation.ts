import { execFile } from 'child_process'
import { promisify } from 'util'
import { writeFileSync, existsSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { readConfig } from '../config/env'

const PYTHON = readConfig().PYTHON_PATH || 'python'
const SCRIPT_DIR = join(tmpdir(), 'erect3d-ml')
const SEGMENT_SCRIPT = join(SCRIPT_DIR, 'segment.py')

const SEGMENT_PY = `
import sys, json, base64, io
from PIL import Image
import numpy as np
import torch
import torchvision
from torchvision.models.segmentation import deeplabv3_resnet50

# Pretrained on COCO: 21 classes including person, car, etc.
# For architectural drawings, we use it as a general edge/structure detector.
model = deeplabv3_resnet50(weights='DEFAULT')
model.eval()

def run(image_path):
    img = Image.open(image_path).convert('RGB')
    w, h = img.size
    # Resize for efficient inference
    max_side = 512
    scale = min(max_side / w, max_side / h)
    new_w, new_h = int(w * scale), int(h * scale)
    img_resized = img.resize((new_w, new_h))
    from torchvision.transforms import functional as F
    from torchvision.transforms import Compose, Normalize
    transform = Compose([
        F.to_tensor,
        Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    input_tensor = transform(img_resized).unsqueeze(0)
    with torch.no_grad():
        output = model(input_tensor)['out'][0]
    predictions = output.argmax(0).byte().cpu().numpy()
    # Resize back to original dimensions
    pred_img = Image.fromarray(predictions.astype(np.uint8))
    pred_resized = pred_img.resize((w, h), Image.NEAREST)
    pred_array = np.array(pred_resized)
    # Return unique segments with their coverage
    unique, counts = np.unique(pred_array, return_counts=True)
    total = w * h
    segments = []
    for cls_id, count in zip(unique.tolist(), counts.tolist()):
        segments.append({
            'class_id': cls_id,
            'coverage': count / total,
        })
    print(json.dumps({'segments': segments, 'width': w, 'height': h}))

if __name__ == '__main__':
    run(sys.argv[1])
`

if (!existsSync(SCRIPT_DIR)) mkdirSync(SCRIPT_DIR, { recursive: true })
if (!existsSync(SEGMENT_SCRIPT)) writeFileSync(SEGMENT_SCRIPT, SEGMENT_PY)

const execFileAsync = promisify(execFile)

export type SegmentInfo = {
  classId: number
  coverage: number
}

export type SegmentationResult = {
  segments: SegmentInfo[]
  width: number
  height: number
}

/**
 * Run semantic segmentation on the source image using a pretrained
 * DeepLabV3-ResNet50 model. Returns per-class coverage statistics that
 * can be used to validate Gemini's interpretation (e.g., confirming
 * wall-like regions exist where walls are claimed).
 *
 * Note: COCO pretrained classes are not architecture-specific. This is
 * an independent structural signal, not a semantic classification.
 * Fine-tuning on architectural data would dramatically improve results.
 */
export async function runSegmentation(
  bytes: Uint8Array,
): Promise<SegmentationResult> {
  const imagePath = join(SCRIPT_DIR, `segment_${Date.now()}.png`)
  writeFileSync(imagePath, bytes)
  try {
    const { stdout } = await execFileAsync(PYTHON, [SEGMENT_SCRIPT, imagePath], {
      maxBuffer: 50 * 1024 * 1024,
      timeout: 180000,
    })
    return JSON.parse(stdout.trim())
  } finally {
    try { require('fs').unlinkSync(imagePath) } catch {}
  }
}
