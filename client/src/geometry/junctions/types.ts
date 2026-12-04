import type { Point, Wall } from '../../domain/types'

export type WallEnd = 'start' | 'end'
export type EndConnection =
  | { kind: 'free' }
  | { kind: 'corner'; neighbours: { wall: Wall; end: WallEnd }[] }
  | { kind: 'butt'; wall: Wall }
export type CrossConnection = { offset: number; wall: Wall }
export type WallJoin = {
  start: EndConnection
  end: EndConnection
  crosses: CrossConnection[]
}
export type WallCap = { left: Point; right: Point; joined: boolean }
export type WallSpan = { start: number; end: number; startCap: WallCap; endCap: WallCap }
export type PrismPiece = {
  polygon: Point[]
  bottom: number
  top: number
  kind: 'full' | 'core' | 'skin' | 'skirting'
}

export const emptyJoin = (): WallJoin => ({
  start: { kind: 'free' },
  end: { kind: 'free' },
  crosses: [],
})
