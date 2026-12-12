import type { Database } from '../db/connection'
import type { AnalysisJob } from '../contracts/analysis'
import type { ObjectStore } from '../storage/objects'
import { readStored } from '../storage/objects'
import { bytesHash, sniff } from '../modules/assets/validation'
import { ProviderFailure } from '../modules/ai/provider'
import { prepareAiImage } from './ai-image'
import type { SourceRegion } from './source-region'
import type { Candidate } from '../contracts/analysis'

export async function sourceDocument(
  db: Database,
  store: ObjectStore,
  projectId: string,
  input: AnalysisJob,
) {
  if (!input.document) return undefined
  const reference = input.document
  const [asset] =
    await db`SELECT object_url,sha256 FROM assets WHERE id=${reference.assetId} AND project_id=${projectId} AND state='ready' AND mime='application/pdf' AND kind='source'`
  if (!asset || asset.sha256 !== reference.sha256) throw new ProviderFailure('SOURCE_DOCUMENT_CHANGED', false)
  const bytes = await readStored(store, asset.object_url, 50 * 1024 * 1024)
  if (bytesHash(bytes) !== reference.sha256 || sniff(bytes) !== 'application/pdf')
    throw new ProviderFailure('SOURCE_HASH_MISMATCH', false)
  return { bytes, mime: 'application/pdf' as const, page: reference.page }
}
function candidateCentre(candidate: Candidate) {
  return candidate.points.reduce(
    (sum, point) => ({
      x: sum.x + point.x / candidate.points.length,
      y: sum.y + point.y / candidate.points.length,
    }),
    { x: 0, y: 0 },
  )
}

/**
 * Four quadrants always receive a crop. Quadrants holding measured evidence are
 * tightened to a native-resolution cell around that evidence; empty quadrants
 * keep the broad overlapping crop so nothing is dropped from native inspection.
 */
function detailRegions(area: SourceRegion, evidence: Candidate[]) {
  const quadrants = [
    { x: 0, y: 0, width: 0.55, height: 0.55 },
    { x: 0.45, y: 0, width: 0.55, height: 0.55 },
    { x: 0, y: 0.45, width: 0.55, height: 0.55 },
    { x: 0.45, y: 0.45, width: 0.55, height: 0.55 },
  ].map((region) => ({
    x: area.x + region.x * area.width,
    y: area.y + region.y * area.height,
    width: region.width * area.width,
    height: region.height * area.height,
  }))
  if (!evidence.length) return quadrants
  const centres = evidence.map(candidateCentre),
    cells: { region: SourceRegion; score: number; distance: number; quadrant: number }[] = []
  for (const y of [0, 0.275, 0.55])
    for (const x of [0, 0.275, 0.55]) {
      const region = {
          x: area.x + x * area.width,
          y: area.y + y * area.height,
          width: 0.45 * area.width,
          height: 0.45 * area.height,
        },
        centre = { x: region.x + region.width / 2, y: region.y + region.height / 2 },
        matches = centres.filter(
          (point) =>
            point.x >= region.x &&
            point.x <= region.x + region.width &&
            point.y >= region.y &&
            point.y <= region.y + region.height,
        )
      cells.push({
        region,
        quadrant:
          (centre.x >= area.x + area.width / 2 ? 1 : 0) +
          (centre.y >= area.y + area.height / 2 ? 2 : 0),
        score: matches.length,
        distance: matches.length
          ? matches.reduce((sum, point) => sum + Math.hypot(point.x - centre.x, point.y - centre.y), 0) /
            matches.length
          : Number.POSITIVE_INFINITY,
      })
    }
  return quadrants.map((fallback, quadrant) => {
    const best = cells
      .filter((cell) => cell.quadrant === quadrant)
      .sort((a, b) => b.score - a.score || a.distance - b.distance)[0]!
    return best.score > 0 ? best.region : fallback
  })
}

export async function sourceDetails(
  bytes: Uint8Array,
  width: number,
  height: number,
  complex = false,
  selected?: SourceRegion,
  evidence: Candidate[] = [],
) {
  if (!complex && Math.max(width, height) <= 2400) return []
  const area = selected || { x: 0, y: 0, width: 1, height: 1 },
    result = []
  for (const region of detailRegions(area, evidence)) {
    const image = await prepareAiImage(bytes, region)
    result.push({ ...image, region })
  }
  return result
}
