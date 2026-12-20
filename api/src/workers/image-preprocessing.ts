import sharp from 'sharp'
import { readConfig } from '../config/env'

export type TransformStep = {
  op: 'none' | 'rotate' | 'crop' | 'deskew'
  params: Record<string, number>
  applied: boolean
}

export type PreprocessingResult = {
  /** Preprocessed image bytes (PNG), ready for CV analysis. */
  bytes: Uint8Array
  mime: string
  /** Width/height of the preprocessed image in pixels. */
  width: number
  height: number
  /** Original image dimensions (always preserved). */
  originalWidth: number
  originalHeight: number
  /** Normalised-coordinate transform: maps a point in [0,1] preprocessed space back to [0,1] original space. */
  toOriginal: (p: { x: number; y: number }) => { x: number; y: number }
  /** Maps a point in [0,1] original space to [0,1] preprocessed space. */
  toPreprocessed: (p: { x: number; y: number }) => { x: number; y: number }
  /** Every transform applied, in order. */
  steps: TransformStep[]
  /** Quality assessment of the source drawing. */
  quality: DrawingQuality
}

export type DrawingQuality = {
  /** Estimated resolution category: 'low' (<900px), 'standard' (900-1400px), 'high' (>1400px). */
  resolution: 'low' | 'standard' | 'high'
  /** Blur score (0-1, higher = blurrier). Laplacian variance normalised. */
  blurScore: number
  /** Compression artefacts score (0-1, higher = more artefacts). */
  compressionScore: number
  /** Whether the drawing appears rotated off-axis (>1 degree). */
  rotated: boolean
  /** Estimated rotation angle in degrees. */
  rotationDegrees: number
  /** Fraction of the image that is white margin/background. */
  marginFraction: number
  /** Whether the drawing is suitable for automatic reconstruction without manual review. */
  suitableForAutoReconstruction: boolean
}

const PYTHON = readConfig().PYTHON_PATH || 'python'

const QUALITY_SCRIPT = `
import sys, json, cv2, numpy as np
from PIL import Image

def assess(image_path):
    img = cv2.imread(image_path, cv2.IMREAD_GRAYSCALE)
    if img is None:
        print(json.dumps({'error': 'cannot_read'}))
        return
    h, w = img.shape
    # Resolution category.
    smallest = min(w, h)
    resolution = 'low' if smallest < 900 else ('high' if smallest > 1400 else 'standard')
    # Blur score: Laplacian variance, normalised to 0-1.
    lap_var = cv2.Laplacian(img, cv2.CV_64F).var()
    blur_score = 1.0 / (1.0 + lap_var / 500.0)
    # Compression artefacts: blockiness via 8x8 DCT energy at high frequencies.
    compression_score = 0.0
    try:
        f = np.float32(img) / 255.0
        dct = cv2.dct(f)
        high_freq = np.abs(dct[4:, 4:]).mean()
        compression_score = min(1.0, high_freq * 10.0)
    except Exception:
        compression_score = 0.5
    # Rotation: detect dominant line angle via Hough transform.
    edges = cv2.Canny(img, 50, 150, apertureSize=3)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 180, threshold=60, minLineLength=60, maxLineGap=5)
    rotation = 0.0
    if lines is not None and len(lines) > 0:
        angles = []
        for line in lines[:, 0, :]:
            x1, y1, x2, y2 = line
            ang = np.degrees(np.arctan2(y2 - y1, x2 - x1))
            angles.append(ang)
        if angles:
            angles = np.array(angles)
            # Cluster angles near 0 or 90 degrees.
            h_or_v = angles[(np.abs(angles) < 10) | (np.abs(np.abs(angles) - 90) < 10)]
            if len(h_or_v) > 5:
                deviation = np.abs(h_or_v - np.round(h_or_v / 90) * 90)
                rotation = float(np.median(deviation))
    # Margin fraction: fraction of pixels near edges that are white.
    border = max(2, int(min(w, h) * 0.02))
    edge = img.copy()
    edge[:border, :] = 255
    edge[-border:, :] = 255
    edge[:, :border] = 255
    edge[:, -border:] = 255
    margin_fraction = float((edge == 255).mean())
    suitable = (
        resolution != 'low'
        and blur_score < 0.7
        and compression_score < 0.6
        and rotation < 3.0
        and margin_fraction < 0.8
    )
    print(json.dumps({
        'resolution': resolution,
        'blurScore': round(blur_score, 4),
        'compressionScore': round(compression_score, 4),
        'rotated': rotation > 1.0,
        'rotationDegrees': round(rotation, 2),
        'marginFraction': round(margin_fraction, 4),
        'suitableForAutoReconstruction': bool(suitable),
    }))

if __name__ == '__main__':
    assess(sys.argv[1])
`

function ensureQualityScript(): void {
  const fs = require('fs')
  const path = require('path')
  const { tmpdir } = require('os')
  const dir = path.join(tmpdir(), 'erect3d-ml')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  const script = path.join(dir, 'quality.py')
  if (!fs.existsSync(script)) fs.writeFileSync(script, QUALITY_SCRIPT)
}

/**
 * Assess source drawing quality: resolution, blur, compression, rotation,
 * margin fraction, and suitability for automatic reconstruction.
 */
export async function assessDrawingQuality(
  bytes: Uint8Array,
): Promise<DrawingQuality> {
  const fs = require('fs')
  const path = require('path')
  const { tmpdir } = require('os')
  const { execFile } = require('child_process')
  const { promisify } = require('util')
  const execFileAsync = promisify(execFile)

  ensureQualityScript()
  const script = path.join(tmpdir(), 'erect3d-ml', 'quality.py')
  const imagePath = path.join(tmpdir(), `quality_${Date.now()}.png`)
  fs.writeFileSync(imagePath, bytes)
  try {
    const { stdout } = await execFileAsync(PYTHON, [script, imagePath], {
      maxBuffer: 10 * 1024 * 1024,
      timeout: 60000,
    })
    return JSON.parse(stdout.trim()) as DrawingQuality
  } finally {
    try { fs.unlinkSync(imagePath) } catch {}
  }
}

/**
 * Detect the drawing's content bounding box and remove white margins.
 * Returns the normalised [0,1] region of the content within the original image.
 */
export function detectContentBounds(
  bytes: Uint8Array,
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number } | null {
  const ink = (x: number, y: number) => {
    const px = Math.round(x),
      py = Math.round(y)
    if (px < 0 || py < 0 || px >= width || py >= height) return false
    const at = (py * width + px) * 4
    const gray =
      bytes[at] * 0.2126 + bytes[at + 1] * 0.7152 + bytes[at + 2] * 0.0722
    return gray < 200
  }

  let minX = width,
    minY = height,
    maxX = 0,
    maxY = 0
  const step = Math.max(1, Math.floor(Math.min(width, height) / 200))
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (ink(x, y)) {
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null

  const pad = Math.max(2, Math.floor(Math.min(width, height) * 0.01))
  minX = Math.max(0, minX - pad)
  minY = Math.max(0, minY - pad)
  maxX = Math.min(width - 1, maxX + pad)
  maxY = Math.min(height - 1, maxY + pad)

  return {
    x: minX / width,
    y: minY / height,
    width: (maxX - minX) / width,
    height: (maxY - minY) / height,
  }
}

/**
 * Estimate the rotation angle of a drawing in degrees, using Hough line
 * detection on dark pixels. Returns 0 when no dominant axis is found.
 */
export function estimateRotationDegrees(
  bytes: Uint8Array,
  width: number,
  height: number,
): number {
  const ink = (x: number, y: number) => {
    const px = Math.round(x),
      py = Math.round(y)
    if (px < 0 || py < 0 || px >= width || py >= height) return false
    const at = (py * width + px) * 4
    const gray =
      bytes[at] * 0.2126 + bytes[at + 1] * 0.7152 + bytes[at + 2] * 0.0722
    return gray < 190
  }

  // Sample dark pixels along a grid to find dominant line orientations.
  const step = Math.max(2, Math.floor(Math.min(width, height) / 300))
  const angles: number[] = []
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (!ink(x, y)) continue
      // Look at a small neighbourhood to estimate local edge direction.
      let dx = 0,
        dy = 0,
        count = 0
      for (let dy2 = -2; dy2 <= 2; dy2++)
        for (let dx2 = -2; dx2 <= 2; dx2++) {
          if (ink(x + dx2, y + dy2)) {
            dx += dx2
            dy += dy2
            count++
          }
        }
      if (count > 2) {
        const ang = (Math.atan2(dy, dx) * 180) / Math.PI
        angles.push(ang)
      }
    }
  }
  if (angles.length < 10) return 0

  // Cluster angles near 0 (horizontal) or 90 (vertical).
  const hV = angles.filter(
    (a) => Math.abs(a) < 15 || Math.abs(Math.abs(a) - 90) < 15,
  )
  if (hV.length < 5) return 0

  const deviations = hV.map((a) => {
    const nearest90 = Math.round(a / 90) * 90
    return Math.abs(a - nearest90)
  })
  deviations.sort((a, b) => a - b)
  const median = deviations[Math.floor(deviations.length / 2)]
  return median
}

/**
 * Preprocess an uploaded drawing for CV analysis:
 *   1. Detect content bounds and crop whitespace (preserving original coords).
 *   2. Detect rotation and deskew if needed (>1 degree).
 *   3. Assess drawing quality (blur, compression, resolution).
 *   4. Return preprocessed bytes with a full coordinate transform.
 *
 * The original image is never modified. All coordinates are tracked so that
 * CV results can be mapped back to the original full-image coordinate system.
 */
export async function preprocessImage(
  bytes: Uint8Array,
  mime: string,
): Promise<PreprocessingResult> {
  const metadata = await sharp(bytes, { limitInputPixels: 100_000_000 }).metadata()
  const originalWidth = metadata.width ?? 0
  const originalHeight = metadata.height ?? 0
  const steps: TransformStep[] = []
  let working = bytes
  let workingMime = mime
  let currentWidth = originalWidth
  let currentHeight = originalHeight

  // --- Step 1: Detect content bounds and crop margins ---
  const bounds = detectContentBounds(working, currentWidth, currentHeight)
  if (bounds && (bounds.width < 0.95 || bounds.height < 0.95)) {
    const left = Math.floor(bounds.x * currentWidth)
    const top = Math.floor(bounds.y * currentHeight)
    const cropWidth = Math.max(1, Math.floor(bounds.width * currentWidth))
    const cropHeight = Math.max(1, Math.floor(bounds.height * currentHeight))
    working = await sharp(working, { limitInputPixels: 100_000_000 })
      .extract({ left, top, width: cropWidth, height: cropHeight })
      .png()
      .toBuffer()
    workingMime = 'image/png'
    currentWidth = cropWidth
    currentHeight = cropHeight
    steps.push({
      op: 'crop',
      params: { left, top, width: cropWidth, height: cropHeight },
      applied: true,
    })
  } else {
    steps.push({ op: 'crop', params: {}, applied: false })
  }

  // --- Step 2: Detect rotation and deskew ---
  const rotation = estimateRotationDegrees(working, currentWidth, currentHeight)
  if (rotation > 1.0 && rotation < 45) {
    // Rotate by the negative of the dominant deviation to align axes.
    const rotateDeg = rotation > 45 ? rotation - 90 : -rotation
    working = await sharp(working, { limitInputPixels: 100_000_000 })
      .rotate(rotateDeg, { background: { r: 255, g: 255, b: 255, alpha: 255 } })
      .png()
      .toBuffer()
    workingMime = 'image/png'
    const rotatedMeta = await sharp(working, { limitInputPixels: 100_000_000 }).metadata()
    currentWidth = rotatedMeta.width ?? currentWidth
    currentHeight = rotatedMeta.height ?? currentHeight
    steps.push({
      op: 'rotate',
      params: { degrees: rotateDeg },
      applied: true,
    })
  } else {
    steps.push({ op: 'rotate', params: { degrees: 0 }, applied: false })
  }

  // --- Step 3: Assess quality ---
  const quality = await assessDrawingQuality(working)

  // --- Step 4: Build coordinate transforms ---
  // Compose crop + rotation transforms. For simplicity, rotation changes
  // dimensions; we approximate the inverse by recomputing bounds on the
  // preprocessed image and applying the inverse crop.
  const toOriginal = (p: { x: number; y: number }) => {
    // Undo rotation approximately: rotation is small (<45 deg), so we
    // map through the cropped space then back to original.
    let x = p.x,
      y = p.y
    if (steps.find((s) => s.op === 'rotate')?.applied) {
      // Inverse rotation around centre.
      const cx = currentWidth / 2,
        cy = currentHeight / 2
      const rad = ((steps.find((s) => s.op === 'rotate')?.params.degrees || 0) * Math.PI) / 180
      const dx = x * currentWidth - cx
      const dy = y * currentHeight - cy
      const cos = Math.cos(-rad),
        sin = Math.sin(-rad)
      x = (cx + dx * cos - dy * sin) / currentWidth
      y = (cy + dx * sin + dy * cos) / currentHeight
    }
    if (bounds) {
      x = bounds.x + x * bounds.width
      y = bounds.y + y * bounds.height
    }
    return { x, y }
  }

  const toPreprocessed = (p: { x: number; y: number }) => {
    let x = p.x,
      y = p.y
    if (bounds) {
      x = (x - bounds.x) / bounds.width
      y = (y - bounds.y) / bounds.height
    }
    if (steps.find((s) => s.op === 'rotate')?.applied) {
      const cx = currentWidth / 2,
        cy = currentHeight / 2
      const rad = ((steps.find((s) => s.op === 'rotate')?.params.degrees || 0) * Math.PI) / 180
      const dx = x * currentWidth - cx
      const dy = y * currentHeight - cy
      const cos = Math.cos(rad),
        sin = Math.sin(rad)
      x = (cx + dx * cos - dy * sin) / currentWidth
      y = (cy + dx * sin + dy * cos) / currentHeight
    }
    return { x, y }
  }

  return {
    bytes: new Uint8Array(working),
    mime: workingMime,
    width: currentWidth,
    height: currentHeight,
    originalWidth,
    originalHeight,
    toOriginal,
    toPreprocessed,
    steps,
    quality,
  }
}
