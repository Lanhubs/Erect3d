import { InstancedMesh, Mesh, type Scene, type WebGLRenderer } from 'three'
export type QualityMode = 'auto' | 'performance' | 'balanced' | 'high'
export type QualityTier = Exclude<QualityMode, 'auto'>
export type GraphicsSnapshot = {
  backend: string
  fps: number
  frameMS: number
  p95: number
  cpuMS: number
  dpr: number
  calls: number
  triangles: number
  instances: number
  objects: number
  textures: number
  geometries: number
  targets: number | null
  memoryMB: number | null
  tier: QualityTier
  drawingWidth?: number
  drawingHeight?: number
}
export type ExtraInfo = {
  render: { calls: number; drawCalls?: number; triangles: number }
  memory: { geometries: number; textures: number; renderTargets?: number; total?: number }
}
export const qualityProfiles = {
  performance: { minDpr: 0.65, maxDpr: 1, shadowSize: 512, memoryMB: 128, detailScale: 0.75 },
  balanced: { minDpr: 0.8, maxDpr: 1.5, shadowSize: 1024, memoryMB: 256, detailScale: 1 },
  high: { minDpr: 1, maxDpr: 2, shadowSize: 2048, memoryMB: 512, detailScale: 1.4 },
} as const
export function nextResolution(dpr: number, frameMS: number, memoryMB: number, tier: QualityTier) {
  const profile = qualityProfiles[tier]
  const pressure = memoryMB > profile.memoryMB
  const change = pressure || frameMS > 24 ? -0.1 : frameMS < 18 ? 0.05 : 0
  return Math.round(Math.max(profile.minDpr, Math.min(profile.maxDpr, dpr + change)) * 100) / 100
}
export function stepDownQualityTier(tier: QualityTier): QualityTier {
  return tier === 'high' ? 'balanced' : 'performance'
}
export function adaptQualityWindow({
  dpr,
  frameMS,
  memoryMB,
  tier,
  mode,
  lastAdjustedAt,
  slowStreak,
  now,
}: {
  dpr: number
  frameMS: number
  memoryMB: number
  tier: QualityTier
  mode: QualityMode
  lastAdjustedAt: number
  slowStreak: number
  now: number
}): { nextDpr?: number; nextTier?: QualityTier; slowStreak: number; adjusted: boolean } {
  const nextStreak = frameMS > 38 ? slowStreak + 1 : 0
  if (now - lastAdjustedAt < 4000) return { slowStreak: nextStreak, adjusted: false }
  if (mode === 'auto' && nextStreak >= 2 && tier !== 'performance') {
    const downgraded = stepDownQualityTier(tier)
    return {
      nextTier: downgraded,
      nextDpr: qualityProfiles[downgraded].maxDpr,
      slowStreak: 0,
      adjusted: true,
    }
  }
  const candidate = nextResolution(dpr, frameMS, memoryMB, tier)
  if (Math.abs(candidate - dpr) >= 0.05) return { nextDpr: candidate, slowStreak: nextStreak, adjusted: true }
  return { slowStreak: nextStreak, adjusted: false }
}
export function collectGraphicsSnapshot(
  gl: WebGLRenderer,
  scene: Scene,
  sortedFrames: number[],
  mean: number,
  cpu: number,
  drawStats: { calls: number; triangles: number },
  tier: QualityTier,
): GraphicsSnapshot {
  let instances = 0,
    objects = 0
  scene.traverseVisible((object) => {
    if (object instanceof Mesh) objects++
    if (object instanceof InstancedMesh) instances += object.count
  })
  const info = gl.info as unknown as ExtraInfo,
    memory = info.memory.total
  return {
    backend: gl.domElement.dataset.graphicsEngine || 'unknown',
    fps: 1000 / mean,
    frameMS: mean,
    p95: sortedFrames[Math.floor(sortedFrames.length * 0.95)],
    cpuMS: cpu / Math.max(1, sortedFrames.length),
    dpr: gl.getPixelRatio(),
    calls: drawStats.calls,
    triangles: drawStats.triangles,
    instances,
    objects,
    textures: info.memory.textures,
    geometries: info.memory.geometries,
    targets: info.memory.renderTargets ?? null,
    memoryMB: memory === undefined ? null : memory / 1048576,
    tier,
    drawingWidth: gl.domElement.width,
    drawingHeight: gl.domElement.height,
  }
}
