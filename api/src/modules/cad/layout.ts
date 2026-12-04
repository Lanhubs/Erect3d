import type { CadBounds, CadPoint } from './types'

export const pagePadding = 24

export type PageLayout = {
  pixelsPerUnit: number
  width: number
  height: number
  /** Drawing units to page pixels, with the vertical axis flipped for image space. */
  toPixel(point: CadPoint): CadPoint
  /** Page pixels to the normalized coordinates the interpreter works in. */
  toNormalized(point: CadPoint): CadPoint
}

/**
 * The drawing-to-page transform shared by the rasteriser and the vector mapper, so a vector
 * wall lands on exactly the line the raster shows.
 */
export function pageLayout(bounds: CadBounds, longSide = 3000): PageLayout {
  const extentX = Math.max(1e-6, bounds.maxX - bounds.minX),
    extentY = Math.max(1e-6, bounds.maxY - bounds.minY),
    longest = Math.max(extentX, extentY),
    interior = Math.max(16, longSide - pagePadding * 2),
    pixelsPerUnit = interior / longest,
    width = Math.max(2, Math.round(extentX * pixelsPerUnit) + pagePadding * 2),
    height = Math.max(2, Math.round(extentY * pixelsPerUnit) + pagePadding * 2)
  const pixel = (point: CadPoint): CadPoint => ({
    x: pagePadding + (point.x - bounds.minX) * pixelsPerUnit,
    y: height - pagePadding - (point.y - bounds.minY) * pixelsPerUnit,
  })
  return {
    pixelsPerUnit,
    width,
    height,
    toPixel: pixel,
    toNormalized: (point: CadPoint): CadPoint => {
      const at = pixel(point)
      return { x: at.x / width, y: at.y / height }
    },
  }
}

/** The bounds of a set of points, or null when there is nothing to bound. */
export function boundsOf(points: CadPoint[]): CadBounds | null {
  if (!points.length) return null
  const bounds: CadBounds = {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  }
  for (const point of points) {
    bounds.minX = Math.min(bounds.minX, point.x)
    bounds.minY = Math.min(bounds.minY, point.y)
    bounds.maxX = Math.max(bounds.maxX, point.x)
    bounds.maxY = Math.max(bounds.maxY, point.y)
  }
  return bounds
}
