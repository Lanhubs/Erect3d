import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type Group, type Matrix4, type InstancedMesh } from 'three'
import type { Level, Selection } from '../domain/types'
import { furnitureParts, type FurniturePart } from './assets'
import { furnitureCatalogEntry } from './catalog'
import { loadNormalizedGltfAsset } from './gltfAssets'
import { useFurnitureReview } from './reviewState'
import { materialKey } from './resources'
import { useRenderResources } from '../rendering/RenderResources'
import { geometryKey } from './geometry'
import { partTransform } from './partTransform'
import { furnitureDatum } from '../geometry/slabDatum'
import type { FurnitureObject } from './types'
type Instance = { id: string; matrix: Matrix4 }
function Batch({
  part,
  instances,
  select,
}: {
  part: FurniturePart
  instances: Instance[]
  select: (selection: Selection) => void
}) {
  const mesh = useRef<InstancedMesh>(null)
  const resources = useRenderResources().furniture
  const geometry = resources.geometry(part),
    material = resources.material(part)
  useLayoutEffect(() => {
    resources.retain(part)
    return () => resources.release(part)
  }, [resources, part])
  useLayoutEffect(() => {
    instances.forEach((instance, i) => mesh.current!.setMatrixAt(i, instance.matrix))
    mesh.current!.instanceMatrix.needsUpdate = true
    mesh.current!.computeBoundingSphere()
  }, [instances])
  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, instances.length]}
      dispose={null}
      castShadow
      receiveShadow
      frustumCulled
      onClick={(event) => {
        event.stopPropagation()
        if (event.instanceId !== undefined) select({ kind: 'furniture', id: instances[event.instanceId].id })
      }}
    ></instancedMesh>
  )
}
function GltfFurnitureItem({
  object,
  url,
  select,
  fallback,
  datum,
}: {
  object: FurnitureObject
  url: string
  select: (selection: Selection) => void
  fallback: () => void
  datum: number
}) {
  const [model, setModel] = useState<Group | null>(null)
  useEffect(() => {
    let cancelled = false
    void loadNormalizedGltfAsset(url).then((loaded) => {
      if (cancelled) return
      if (!loaded) fallback()
      else setModel(loaded.clone())
    })
    return () => {
      cancelled = true
    }
  }, [url, fallback])
  if (!model) return null
  return (
    <group
      position={[object.position.x, datum, object.position.z]}
      rotation={[0, (-object.rotation * Math.PI) / 180, 0]}
      scale={[object.width, object.height, object.depth]}
      onClick={(event) => {
        event.stopPropagation()
        select({ kind: 'furniture', id: object.id })
      }}
    >
      <primitive object={model} />
    </group>
  )
}
export function FurnitureMeshes({
  level,
  selection,
  select,
}: {
  level: Level
  selection: Selection
  select: (selection: Selection) => void
}) {
  const shown = useFurnitureReview((state) => state.shown)
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({})
  const gltfItems = useMemo(
    () =>
      (level.furniture || [])
        .map((object) => {
          const url = object.modelUrl || furnitureCatalogEntry(object.type, object.assetId).modelUrl
          return url && !failedUrls[url] ? { object, url } : null
        })
        .filter((item): item is { object: FurnitureObject; url: string } => Boolean(item)),
    [level.furniture, failedUrls],
  )
  const batches = useMemo(() => {
    const gltfIds = new Set(gltfItems.map((item) => item.object.id))
    const groups = new Map<string, { part: FurniturePart; instances: Instance[] }>()
    for (const object of level.furniture || []) {
      if (gltfIds.has(object.id)) continue
      for (const part of furnitureParts(object)) {
        const key = `${geometryKey(part)}:${materialKey(part)}`
        const batch = groups.get(key) || { part, instances: [] }
        batch.instances.push({
          id: object.id,
          matrix: partTransform(object, part, furnitureDatum(level, object.position)),
        })
        groups.set(key, batch)
      }
    }
    return [...groups.entries()]
  }, [level.furniture, gltfItems])
  if (!shown) return null
  const selected = level.furniture?.find((item) => item.id === selection?.id)
  return (
    <group name="Furniture">
      {batches.map(([key, batch]) => (
        <Batch key={`${key}:${batch.instances.length}`} {...batch} select={select} />
      ))}
      {gltfItems.map(({ object, url }) => (
        <GltfFurnitureItem
          key={`${object.id}:${url}`}
          object={object}
          url={url}
          select={select}
          datum={furnitureDatum(level, object.position)}
          fallback={() => setFailedUrls((prev) => ({ ...prev, [url]: true }))}
        />
      ))}
      {selected && (
        <mesh
          position={[
            selected.position.x,
            furnitureDatum(level, selected.position) + 0.02,
            selected.position.z,
          ]}
          rotation={[-Math.PI / 2, 0, (-selected.rotation * Math.PI) / 180]}
        >
          <planeGeometry args={[selected.width + 0.08, selected.depth + 0.08]} />
          <meshBasicMaterial color="#338ed0" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      )}
    </group>
  )
}
