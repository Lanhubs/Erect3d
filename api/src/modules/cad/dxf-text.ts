import type { IEntity } from 'dxf-parser'
import type { CadPoint } from './types'
import { project, scaleOf, type CadTransform } from './dxf-transform'

const textTypes = new Set(['TEXT', 'MTEXT', 'ATTRIB'])

/** A piece of drawing text with the place and the size it carries. */
export type CadText = { at: CadPoint; height: number; text: string }

/** Whether an entity carries text rather than geometry. */
export const isTextEntity = (entity: IEntity) => textTypes.has(entity.type)

/**
 * Text is read, never obeyed: a plan's own words are source data that may describe the area
 * they are marked on, so they are recorded as evidence rather than followed as instructions.
 */
export function readText(entity: IEntity, transform: CadTransform): CadText | null {
  const value = entity as unknown as {
    text?: string
    startPoint?: { x: number; y: number }
    position?: { x: number; y: number }
    textHeight?: number
    height?: number
  }
  const at = value.startPoint || value.position
  const text = (value.text || '').replace(/\\P|[{}]/g, ' ').trim()
  if (!text || !at) return null
  return {
    at: project(at, transform),
    height: (value.textHeight || value.height || 0) * scaleOf(transform),
    text,
  }
}
