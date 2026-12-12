import cvModule from '@techstark/opencv-js'
import { diagonalWalls } from './diagonalWalls'

let ready: Promise<typeof cvModule> | undefined

function openCV() {
  ready ??= (async () => {
    const cv = await cvModule
    if (!cv.Mat)
      await new Promise<void>((resolve) => {
        cv.onRuntimeInitialized = resolve
      })
    return cv
  })()
  return ready
}

export async function preparePlan(pixels: Uint8ClampedArray, width: number, height: number) {
  if (width <= 0 || height <= 0) return { structural: new Uint8Array(0), fine: new Uint8Array(0) }
  const cv = await openCV()
  const rgba = new cv.Mat(height, width, cv.CV_8UC4)
  const gray = new cv.Mat(),
    smooth = new cv.Mat(),
    binary = new cv.Mat(),
    fine = new cv.Mat()
  try {
    rgba.data.set(pixels)
    // Transparent PNG margins render white in the editor. Composite them over
    // white here too, so their hidden black RGB channels never become walls.
    for (let index = 0; index < rgba.data.length; index += 4) {
      const alpha = rgba.data[index + 3]
      if (alpha === 255) continue
      const transparency = 255 - alpha
      for (let channel = 0; channel < 3; channel++)
        rgba.data[index + channel] = Math.round(
          (rgba.data[index + channel] * alpha + 255 * transparency) / 255,
        )
      rgba.data[index + 3] = 255
    }
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY)
    const smallestSide = Math.min(width, height)
    const first = gray.data[0]
    let uniform = true
    for (let index = 1; index < gray.data.length; index++)
      if (gray.data[index] !== first) {
        uniform = false
        break
      }
    // Preserve the proven Otsu mask and supplement it with adaptive local detail.
    // Adaptive-only thresholding can erase faint stair treads and narrow frames.
    cv.threshold(gray, fine, 0, 255, cv.THRESH_BINARY_INV | cv.THRESH_OTSU)
    // Measure illumination over large regions rather than JPEG palette noise.
    // Clean digital drawings keep Otsu exactly; scanned gradients use adaptive.
    let minimumBackground = 255,
      maximumBackground = 0
    for (let top = 0; top < height; top += 64)
      for (let left = 0; left < width; left += 64) {
        let sum = 0,
          count = 0
        for (let y = top; y < Math.min(top + 64, height); y++)
          for (let x = left; x < Math.min(left + 64, width); x++) {
            sum += gray.data[y * width + x]
            count++
          }
        const average = sum / count
        minimumBackground = Math.min(minimumBackground, average)
        maximumBackground = Math.max(maximumBackground, average)
      }
    const illuminationRange = maximumBackground - minimumBackground
    if (smallestSide >= 3 && !uniform && illuminationRange > 100) {
      const blockSize = Math.min(31, Math.max(3, Math.floor(smallestSide / 12) | 1))
      cv.adaptiveThreshold(gray, fine, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, blockSize, 5)
    }
    if (Math.min(width, height) >= 300) cv.medianBlur(gray, smooth, 3)
    cv.threshold(
      Math.min(width, height) >= 300 ? smooth : gray,
      binary,
      0,
      255,
      cv.THRESH_BINARY_INV | cv.THRESH_OTSU,
    )
    return {
      structural: Uint8Array.from(binary.data, (value) => (value > 0 ? 1 : 0)),
      fine: Uint8Array.from(fine.data, (value) => (value > 0 ? 1 : 0)),
    }
  } finally {
    rgba.delete()
    gray.delete()
    smooth.delete()
    binary.delete()
    fine.delete()
  }
}

export async function scanDiagonals(mask: Uint8Array, width: number, height: number) {
  const cv = await openCV(),
    image = new cv.Mat(height, width, cv.CV_8UC1),
    lines = new cv.Mat()
  try {
    image.data.set(mask.map((value) => (value ? 255 : 0)))
    const minimum = Math.max(20, Math.min(width, height) * 0.04)
    cv.HoughLinesP(image, lines, 1, Math.PI / 360, Math.round(minimum), minimum, 2)
    return diagonalWalls(lines.data32S, mask, width, height)
  } finally {
    image.delete()
    lines.delete()
  }
}
