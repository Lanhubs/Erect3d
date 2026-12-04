import { expect, test } from 'bun:test'
import { blankLevel } from '../src/domain/levels'
import type { Point, Wall } from '../src/domain/types'
import { furnitureCatalogByCategory, furnitureCatalogEntry } from '../src/furniture/catalog'
import { furnitureIssues, newFurniture } from '../src/furniture/entities'
import { loadNormalizedGltfAsset } from '../src/furniture/gltfAssets'
import { autoPlaceFurnitureInRoom, placeFurnitureIntelligently } from '../src/furniture/placement'

const p = (x: number, z: number): Point => ({ x, z })
const wall = (id: string, start: Point, end: Point): Wall => ({
  id,
  start,
  end,
  thickness: 0.16,
  height: 2.8,
  material: 'plaster',
})

function apartmentLevel() {
  const level = blankLevel('Ground', 0, 3)
  level.rooms = [
    { id: 'living', name: 'Living Room', material: 'oak', polygon: [p(0, 0), p(5, 0), p(5, 5), p(0, 5)] },
    { id: 'bath', name: 'Bathroom', material: 'tile', polygon: [p(5, 0), p(7.6, 0), p(7.6, 3), p(5, 3)] },
    { id: 'bed', name: 'Master Bedroom', material: 'oak', polygon: [p(5, 3), p(9, 3), p(9, 7), p(5, 7)] },
  ]
  level.walls = [
    wall('w-top', p(0, 0), p(7.6, 0)),
    wall('w-left', p(0, 0), p(0, 5)),
    wall('w-living-bottom', p(0, 5), p(5, 5)),
    wall('w-split', p(5, 0), p(5, 7)),
    wall('w-bath-bottom', p(5, 3), p(9, 3)),
    wall('w-bath-right', p(7.6, 0), p(7.6, 3)),
    wall('w-bed-right', p(9, 3), p(9, 7)),
    wall('w-bed-bottom', p(5, 7), p(9, 7)),
  ]
  level.doors = [
    { id: 'd-bath', wallId: 'w-split', offset: 1.0, width: 0.9, height: 2.1, hinge: 'left', swing: 'in' },
    { id: 'd-bed', wallId: 'w-split', offset: 4.5, width: 0.9, height: 2.1, hinge: 'left', swing: 'out' },
  ]
  level.windows = [{ id: 'win-bed', wallId: 'w-bed-bottom', offset: 1.2, width: 1.6, height: 1.4, sill: 0.9 }]
  level.furniture = []
  return level
}

test('smart placement chooses matching rooms, aligns backs to clear walls, and avoids overlaps and swings', () => {
  const level = apartmentLevel()
  const toilet = placeFurnitureIntelligently(level, [level], 'toilet')
  expect(toilet.roomId).toBe('bath')
  expect(furnitureIssues(toilet, level).issues).toEqual([])
  level.furniture!.push(toilet)

  const bed = placeFurnitureIntelligently(level, [level], 'bed')
  expect(bed.roomId).toBe('bed')
  expect(furnitureIssues(bed, level).issues).toEqual([])
  level.furniture!.push(bed)

  const table = placeFurnitureIntelligently(level, [level], 'dining-table')
  expect(table.roomId).toBe('living')
  expect(furnitureIssues(table, level).issues).toEqual([])
})

test('validation catches OBB collisions, door swing interference, window obstruction, and allows chair tuck', () => {
  const level = apartmentLevel()
  const table = newFurniture(level, 'dining-table', p(2.5, 2.5))
  const sofaOverlap = newFurniture(level, 'sofa', p(2.7, 2.5))
  sofaOverlap.rotation = 35
  const chairTucked = newFurniture(level, 'dining-chair', p(2.5, 3.0))
  level.furniture = [table, sofaOverlap]
  expect(furnitureIssues(sofaOverlap, level).issues).toContain('Overlaps existing furniture')

  level.furniture = [table, chairTucked]
  expect(furnitureIssues(chairTucked, level).issues).not.toContain('Overlaps existing furniture')

  // Door d-bath is on w-split (x=5, down) offset 1.0..1.9, swing:'in' => swings toward +X (5..5.9, z~1..1.9)
  const blockingSwing = newFurniture(level, 'storage-cabinet', p(5.55, 1.45))
  expect(furnitureIssues(blockingSwing, level).issues).toContain('Blocks a door swing')

  // Tall wardrobe directly blocking low-sill window on w-bed-bottom (x=5..9 at z=7, offset 1.2..2.8 -> x=6.2..7.8)
  const tallBlockingWin = newFurniture(level, 'wardrobe', p(7, 6.55))
  expect(tallBlockingWin.height).toBeGreaterThan(0.95)
  expect(furnitureIssues(tallBlockingWin, level).issues).toContain('Obstructs a window')

  // Desk height 0.85 <= sill 0.9 does not obstruct the window glazing
  const lowDeskUnderWin = newFurniture(level, 'desk', p(7, 6.55))
  lowDeskUnderWin.rotation = 180
  expect(furnitureIssues(lowDeskUnderWin, level).issues).not.toContain('Obstructs a window')

  // Relocating tall wardrobe removes issues cleanly
  const fixed = autoPlaceFurnitureInRoom(tallBlockingWin, level, [level])
  expect(fixed).not.toBeNull()
  expect(furnitureIssues(fixed!, level).issues).toEqual([])
})

test('catalog metadata and non-browser glTF fallback behave deterministically', async () => {
  const meta = furnitureCatalogEntry('bed', 'queen')
  expect(meta.category).toBe('bedroom')
  expect(meta.wallAlignment).toBe('back')
  expect(meta.dimensions).toEqual([1.6, 2.05, 1])
  expect(furnitureCatalogByCategory('bathroom').length).toBeGreaterThanOrEqual(4)
  expect(await loadNormalizedGltfAsset('/missing-test-asset.glb')).toBeNull()
})
