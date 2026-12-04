/** What a layer is expected to carry. A layer that says nothing stays unknown. */
export type LayerRole =
  | 'wall'
  | 'opening'
  | 'room'
  | 'furniture'
  | 'column'
  | 'stair'
  | 'annotation'
  | 'dimension'
  | 'title'
  | 'unknown'

type Rule = { role: LayerRole; pattern: RegExp }

// Ordered: the first rule that matches a layer wins, so sheet furniture is never read as a wall.
const rules: Rule[] = [
  { role: 'title', pattern: /title|frame|border|sheet|legend|logo|viewport/i },
  { role: 'dimension', pattern: /\bdim|measure|annotat|\bgrid|tick|axis/i },
  { role: 'stair', pattern: /stair|step|flight|escalat|ladder/i },
  { role: 'column', pattern: /col(umn)?s?($|[^a-z])|pillar/i },
  { role: 'opening', pattern: /door|window|glaz|opening|curtain|shutter|louvre|jalousie/i },
  { role: 'furniture', pattern: /furn|equip|fixture|sanitary|appliance|fitting/i },
  { role: 'room', pattern: /room|space|zone|\bhall|corridor|circulat|partition/i },
  { role: 'wall', pattern: /wall|walls|arch|struct|poche|shell|enclos|exterior|interior/i },
  { role: 'annotation', pattern: /text|label|hatch|symbol|\bkey|note/i },
]

const exact: Record<string, LayerRole> = {
  '0': 'unknown',
  defpoints: 'unknown',
  wall: 'wall',
  walls: 'wall',
  'a-wall': 'wall',
  'a-walls': 'wall',
  'a-wall-': 'wall',
  'w-wall': 'wall',
  'w-walls': 'wall',
  door: 'opening',
  doors: 'opening',
  window: 'opening',
  windows: 'opening',
  room: 'room',
  rooms: 'room',
  space: 'room',
  spaces: 'room',
  column: 'column',
  columns: 'column',
  stair: 'stair',
  stairs: 'stair',
  text: 'annotation',
  labels: 'annotation',
  dimensions: 'dimension',
  dims: 'dimension',
}

/** Layer names are trimmed and lower-cased before matching, so casing never decides a role. */
export function layerRole(layer: string): LayerRole {
  const name = (layer || '').trim().toLowerCase()
  if (!name) return 'unknown'
  const known = exact[name]
  if (known) return known
  for (const rule of rules) if (rule.pattern.test(name)) return rule.role
  return 'unknown'
}

const numericLayer = /^\d+$/

/**
 * A converter that flattens layer names leaves only numbers behind, so the drawing's own
 * convention can no longer be trusted and the geometry carries the reading instead.
 */
export function normalisedLayers(layers: string[]): boolean {
  const named = layers.map((layer) => (layer || '').trim()).filter(Boolean)
  if (!named.length) return false
  const numeric = named.filter((layer) => numericLayer.test(layer)).length
  if (numeric / named.length >= 0.5) return true
  return named.every((layer) => numericLayer.test(layer) || /^layer$/i.test(layer))
}
