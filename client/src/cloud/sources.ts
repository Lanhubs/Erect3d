import { api, privateAssetUrl, browserLock } from './api'
import { getBlob, putBlob, deleteBlob, getTask, putTask } from './cache'
import type { SourceDocument } from '../domain/types'
import { isCadMime, isPdfMime } from '../domain/sourceMime'
export type SourceLink = { source_id: string; original_asset_id: string; raster_asset_id: string }
export type StorageSavings = { inputBytes: number; storedBytes: number; savedBytes: number; method: string }
type Uploaded = {
  assetId: string
  metadata: { width?: number; height?: number; orientation?: number }
  optimization: StorageSavings
}
type UploadTask = {
  originalAssetId?: string
  rasterAssetId?: string
  originalUploadKey?: string
  rasterUploadKey?: string
  originalMetadata?: Uploaded['metadata']
  savings?: StorageSavings[]
}
export const sourceLinks = (projectId: string) => api.request<SourceLink[]>(`/projects/${projectId}/sources`)
export async function downloadPrivateAsset(projectId: string, assetId: string) {
  const ticket = await api.request<{ downloadUrl: string }>(
    `/projects/${projectId}/assets/${assetId}/download`,
  )
  const response = await fetch(privateAssetUrl(ticket.downloadUrl), {
    credentials: 'omit',
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('The private plan download failed. Retry to get a new signed link.')
  return response.blob()
}
export async function loadPrivateSource(key: string, projectId: string, id: string) {
  const cached = await getBlob(key, id)
  if (cached) return cached
  const sourceId = id.replace(/:original$/, '')
  const link = (await sourceLinks(projectId)).find((link) => link.source_id === sourceId)
  const task = (await getTask<UploadTask>(`${key}/upload/${sourceId}`)) || {}
  // The source link expires after a day, so the recorded upload task is the second way back.
  const assetId = link
    ? id.endsWith(':original')
      ? link.original_asset_id
      : link.raster_asset_id
    : id.endsWith(':original')
      ? task.originalAssetId
      : task.rasterAssetId
  if (!assetId) return undefined
  const blob = await downloadPrivateAsset(projectId, assetId)
  await putBlob(key, id, blob)
  return blob
}
export async function uploadAsset(
  projectId: string,
  blob: Blob,
  name: string,
  kind: 'source' | 'raster',
  mime: string,
  key: string,
) {
  const query = new URLSearchParams({ name, kind, mime })
  return api.request<Uploaded>(
    `/projects/${projectId}/assets/optimized-upload?${query}`,
    'POST',
    new Blob([blob], { type: mime }),
    key,
  )
}
async function uprightPng(blob: Blob) {
  const bitmap = await createImageBitmap(blob),
    canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  try {
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare the upright plan'))),
        'image/png',
      ),
    )
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
export async function uploadPrivateSource(
  key: string,
  projectId: string,
  source: SourceDocument,
  report?: (savings: StorageSavings[]) => void,
) {
  return browserLock(`erect-upload:${key}:${source.id}`, () => uploadSource(key, projectId, source, report))
}
async function uploadSource(
  key: string,
  projectId: string,
  source: SourceDocument,
  report?: (savings: StorageSavings[]) => void,
) {
  const linked = (await sourceLinks(projectId)).find((link) => link.source_id === source.id)
  if (linked) {
    report?.([])
    return linked.raster_asset_id
  }
  const taskKey = `${key}/upload/${source.id}`
  const task = (await getTask<UploadTask>(taskKey)) || {}
  const image = await getBlob(key, source.id)
  if (!image) throw new Error('Import this plan again to upload its original file.')
  // Vector sources keep their original bytes; the cached raster is what analysis reads.
  const vector = isPdfMime(source.mime) || isCadMime(source.mime)
  const original = vector ? await originalDrawing(key, projectId, source.id, task) : image
  if (!original) throw new Error('The original vector drawing is missing. Import it again.')
  if (!task.originalAssetId) {
    task.originalUploadKey ||= crypto.randomUUID()
    await putTask(taskKey, task)
    const uploaded = await uploadAsset(
      projectId,
      original,
      source.name,
      'source',
      source.mime,
      task.originalUploadKey,
    )
    task.originalAssetId = uploaded.assetId
    task.originalMetadata = uploaded.metadata
    task.savings = [uploaded.optimization]
    await putTask(taskKey, task)
  }
  if (!task.rasterAssetId) {
    const originalIsUpright =
      !vector &&
      task.originalMetadata?.orientation === 1 &&
      task.originalMetadata.width === source.width &&
      task.originalMetadata.height === source.height
    if (originalIsUpright) task.rasterAssetId = task.originalAssetId
    else {
      const png = vector ? image : await uprightPng(image)
      task.rasterUploadKey ||= crypto.randomUUID()
      await putTask(taskKey, task)
      const uploaded = await uploadAsset(
        projectId,
        png,
        `${source.name} (upright page)`,
        'raster',
        'image/png',
        task.rasterUploadKey,
      )
      task.rasterAssetId = uploaded.assetId
      task.savings = [...(task.savings || []), uploaded.optimization]
    }
    await putTask(taskKey, task)
  }
  await api.request(`/projects/${projectId}/sources/${source.id}`, 'PUT', {
    originalAssetId: task.originalAssetId,
    rasterAssetId: task.rasterAssetId,
    ...(source.page ? { page: source.page } : {}),
  })
  // The cloud now holds the drawing, so the browser keeps no second copy of the whole file.
  if (vector) await deleteBlob(key, `${source.id}:original`)
  report?.(task.savings || [])
  return task.rasterAssetId
}

/** The drawing bytes, from the browser cache or, once released, from the cloud that holds them. */
async function originalDrawing(key: string, projectId: string, sourceId: string, task: UploadTask) {
  const cached = await getBlob(key, `${sourceId}:original`)
  if (cached) return cached
  if (!task.originalAssetId) return undefined
  return downloadPrivateAsset(projectId, task.originalAssetId)
}
export async function syncPrivateSources(key: string, projectId: string, sources: SourceDocument[]) {
  if (!sources.length) return
  const links = await sourceLinks(projectId)
  for (const source of sources)
    if (!links.some((link) => link.source_id === source.id) && (await getBlob(key, source.id))) {
      await uploadPrivateSource(key, projectId, source)
    }
}
