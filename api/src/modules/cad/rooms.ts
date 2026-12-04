import type { CadEntity } from './dxf-geometry'
import type { CadPoint } from './types'
import type { ClassifiedRoom, ClassifiedText } from './classification'

const roomWords = [
  'living',
  'lounge',
  'kitchen',
  'dining',
  'bedroom',
  'bath',
  'bathroom',
  'shower',
  'toilet',
  'powder',
  'laundry',
  'utility',
  'garage',
  'carport',
  'porch',
  'patio',
  'hall',
  'hallway',
  'corridor',
  'landing',
  'office',
  'study',
  'library',
  'den',
  'playroom',
  'nursery',
  'store',
  'storage',
  'pantry',
  'closet',
  'wardrobe',
  'mezzanine',
  'balcony',
  'terrace',
  'veranda',
  'deck',
  'workshop',
  'shed',
  'foyer',
  'entrance',
  'stair',
  'cellar',
  'basement',
  'attic',
  'guest',
  'dressing',
  'sauna',
  'gym',
  'court',
  'works',
]

const measurement = /^\d+(\.\d+)?\s*(mm|cm|m|ft|in|')?$|^[\d\s.,'x×/:-]+$/

/** Whether a piece of drawing text names a room rather than a dimension or a scale. */
export function roomNameOf(text: string): string | null {
  const value = text.trim()
  if (!value || value.length > 60) return null
  if (measurement.test(value)) return null
  const words = value
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
  if (!words.length) return null
  const matched = words.find((word) => roomWords.includes(word))
  return matched ? value : null
}

/** Whether a point lies inside a closed ring. */
export function insideRing(points: CadPoint[], point: CadPoint): boolean {
  let inside = false
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const current = points[index],
      before = points[previous]
    const straddles = current.y > point.y !== before.y > point.y
    if (!straddles) continue
    const crossing = ((before.x - current.x) * (point.y - current.y)) / (before.y - current.y) + current.x
    if (point.x < crossing) inside = !inside
  }
  return inside
}

export type RoomResult = {
  rooms: ClassifiedRoom[]
  ambiguities: { question: string; options: string[]; chosen: string; evidence: string; confidence: number }[]
}

/**
 * A closed boundary names a room when a label sits inside it; a label on its own names a room
 * without a shape; a boundary nobody labels stays unnamed and is recorded as an open question.
 */
export function rooms(shapes: CadEntity[], texts: ClassifiedText[]): RoomResult {
  const rooms: ClassifiedRoom[] = [],
    ambiguities: RoomResult['ambiguities'] = []
  const named = new Set<string>()
  for (const shape of shapes) {
    const inside = texts.filter((text) => insideRing(shape.points, text.at))
    const labels = inside.map((text) => ({ text, name: roomNameOf(text.text) }))
    const usable = labels.filter((label) => Boolean(label.name))
    if (usable.length === 1) {
      const label = usable[0]
      named.add(label.text.id)
      rooms.push({
        id: '',
        case: 'C14',
        name: label.name!,
        points: shape.points,
        evidence: `room ${label.name} from boundary`,
        confidence: 0.8,
      })
      continue
    }
    rooms.push({
      id: '',
      case: 'C12',
      points: shape.points,
      evidence: 'closed room boundary',
      confidence: 0.6,
    })
    ambiguities.push({
      question: 'Which room does this closed boundary name?',
      options: usable.length ? usable.map((label) => label.name!) : ['an unnamed space'],
      chosen: usable.length ? usable[0].name! : 'an unnamed space',
      evidence:
        usable.length > 1
          ? `${usable.length} labels sit inside the same boundary.`
          : 'No readable label sits inside this boundary, so no name is invented.',
      confidence: usable.length > 1 ? 0.3 : 0.5,
    })
  }
  for (const text of texts) {
    if (named.has(text.id)) continue
    const name = roomNameOf(text.text)
    if (!name) continue
    rooms.push({
      id: '',
      case: 'C13',
      name,
      points: [text.at],
      evidence: `room label ${text.text}`,
      confidence: 0.6,
    })
  }
  return { rooms, ambiguities }
}
