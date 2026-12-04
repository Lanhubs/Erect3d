import { parseDxf } from './dxf-read'
import { blockDepth, placeEntities } from './dxf-transform'
import { describe } from './dxf-geometry'
import { sceneOf } from './dxf-tessellate'
import { classifyLayout } from './classify'
import { segment } from './segment'
import { sceneToSvg } from './svg'
import { maximumRasterSide, svgToPng } from './raster'
import { unitMetres, unitsFromHeader } from './units'
import { CadFailure, type CadConversionResult, type CadLimits, type CadUnit } from './types'
import type { VectorManifest } from './vector-manifest'

export type RenderedPage = {
  index: number
  png: Uint8Array
  width: number
  height: number
  /** Drawing units to page pixels, so a page's scale is known without the drawing again. */
  pixelsPerUnit: number
  /** The vector reading of this page, or null when the drawing could not be classified. */
  manifest: VectorManifest | null
}

export type RenderedDrawing = {
  pages: RenderedPage[]
  /** How many plans the sheet holds, whether or not this request rendered all of them. */
  layoutCount: number
  units: CadUnit
  /** Where the scale came from, so a drawing that states its units is never shown as unitless. */
  unitsOrigin: 'header' | 'inferred' | 'annotated'
  metresPerUnit: number | null
  metresPerPixel: number | null
  entityCount: number
  warnings: string[]
  vectorWarnings: string[]
}

/** ASCII DXF text in, analysis-ready PNG out, with the exact scale when the drawing declares units. */
export async function dxfToRaster(text: string, limits: CadLimits): Promise<CadConversionResult> {
  const model = parseDxf(text, limits.maxEntities),
    placed = placeEntities(model, limits.maxEntities),
    scene = sceneOf(describe(placed), placed.length)
  if (!Number.isFinite(scene.bounds.minX) || (!scene.strokes.length && !scene.labels.length))
    throw new CadFailure('DXF_EMPTY', 'The drawing has nothing that can be drawn')
  const units = unitsFromHeader(model.header),
    page = sceneToSvg(scene, maximumRasterSide),
    png = await svgToPng(page.svg, page.width, page.height),
    metresPerUnit = unitMetres(units)
  return {
    format: 'dxf',
    png,
    width: page.width,
    height: page.height,
    units,
    metresPerPixel: metresPerUnit ? metresPerUnit / page.pixelsPerUnit : null,
    entityCount: scene.entityCount,
    warnings: metresPerUnit ? [] : ['units-unknown'],
  }
}

/**
 * Reads the sheet into the plans it holds. Each plan becomes a page with its own raster and its
 * own vector manifest, so a drawing with three plans is never one squashed image.
 */
export async function dxfToPages(text: string, limits: CadLimits, page?: number): Promise<RenderedDrawing> {
  const model = parseDxf(text, limits.maxEntities),
    placed = placeEntities(model, limits.maxEntities),
    entities = describe(placed),
    layouts = segment(entities),
    units = unitsFromHeader(model.header),
    headerMetres = unitMetres(units)
  const layers = [...new Set(entities.map((entity) => entity.layer).filter(Boolean))]
  const chosen = page ? layouts.filter((layout) => layout.index === page) : layouts
  if (page && !chosen.length) throw new CadFailure('DXF_EMPTY', `The drawing has no plan on page ${page}`)
  const pages: RenderedPage[] = [],
    vectorWarnings: string[] = []
  // A drawing that nests blocks is read to its deepest level, and the reader is told how deep.
  const depth = blockDepth(placed)
  if (depth) vectorWarnings.push(`block depth ${depth}`)
  for (const layout of chosen) {
    const scene = sceneOf(layout.entities, placed.length)
    if (!Number.isFinite(scene.bounds.minX) || (!scene.strokes.length && !scene.labels.length)) continue
    const drawn = sceneToSvg(scene, maximumRasterSide),
      png = await svgToPng(drawn.svg, drawn.width, drawn.height)
    // A drawing that cannot be read as vectors still yields its page; the raster is the fallback.
    let manifest: VectorManifest | null = null
    try {
      manifest = classifyLayout(layout, layouts.length, {
        header: model.header,
        layers,
        longSide: maximumRasterSide,
      })
    } catch (error) {
      vectorWarnings.push(
        `page ${layout.index}: the vector reading failed (${(error as Error)?.message || 'unknown'})`,
      )
    }
    for (const warning of manifest?.warnings || [])
      if (!vectorWarnings.includes(warning)) vectorWarnings.push(warning)
    pages.push({
      index: layout.index,
      png,
      width: drawn.width,
      height: drawn.height,
      pixelsPerUnit: drawn.pixelsPerUnit,
      manifest,
    })
  }
  if (!pages.length) throw new CadFailure('DXF_EMPTY', 'The drawing has nothing that can be drawn')
  const first = pages[0],
    manifest = first.manifest,
    metresPerUnit = manifest ? manifest.metresPerUnit : headerMetres
  return {
    pages,
    layoutCount: layouts.length,
    units: manifest ? manifest.units : units,
    unitsOrigin: manifest ? manifest.unitsOrigin : 'header',
    metresPerUnit: metresPerUnit ?? null,
    metresPerPixel: metresPerUnit ? metresPerUnit / first.pixelsPerUnit : null,
    entityCount: placed.length,
    warnings: headerMetres ? [] : ['units-unknown'],
    vectorWarnings,
  }
}
