import type { ScheduleTable } from './types'
import type { Takeoff } from './takeoff'
import * as a from './assumptions'

const n = (value: number, digits = 2) => Number(value.toFixed(digits))
const point = (row: { x: number; z: number }) => `(${n(row.x)}, ${n(row.z)})`

/**
 * Walls are named for a person on site, never by their internal model id.
 * Numbering is per level, so a single-storey house simply has Wall 1, Wall 2…
 * and the same names appear in the setting-out, trench, lintel and opening tables.
 */
export function wallLabels(t: Takeoff): Map<string, string> {
  const counts = new Map<string, number>(),
    labels = new Map<string, string>()
  for (const row of t.walls) {
    const index = (counts.get(row.levelName) ?? 0) + 1
    counts.set(row.levelName, index)
    labels.set(row.id, t.storeys > 1 ? `${row.levelName} wall ${index}` : `Wall ${index}`)
  }
  return labels
}

export function schedules(t: Takeoff): ScheduleTable[] {
  const ground = t.walls.filter((row) => row.levelName === t.walls[0]?.levelName)
  const labels = wallLabels(t)
  const name = (id: string) => labels.get(id) ?? 'Wall'
  const tables: ScheduleTable[] = [
    {
      id: 'setting-out',
      label: 'Setting out (from your plan)',
      columns: ['Wall', 'Floor', 'Centre line from (m)', 'Centre line to (m)', 'Length (m)', 'Thickness (m)'],
      rows: t.walls.map((row) => [
        name(row.id),
        row.levelName,
        point(row.start),
        point(row.end),
        n(row.length),
        n(row.thickness, 3),
      ]),
      note: 'Peg the wall centre lines from these coordinates, then check both diagonals of the building are equal before concreting.',
    },
    {
      id: 'foundations',
      label: 'Foundation trenches (ground floor)',
      columns: ['Wall', 'Length (m)', 'Trench (m)', 'Depth (m)', 'Concrete (m³)', 'Foundation blocks'],
      rows: ground.map((row) => [
        name(row.id),
        n(row.length),
        n(a.FOOTING_WIDTH + a.EXCAVATION_SIDE_CLEARANCE),
        n(a.FOOTING_DIG_DEPTH),
        n(row.length * a.FOOTING_WIDTH * a.FOOTING_CONCRETE_DEPTH),
        Math.ceil(row.length * a.FOUNDATION_WALL_HEIGHT * a.BLOCKS_PER_M2),
      ]),
      note: 'Rule of thumb for typical low-rise houses: a structural engineer must confirm width, depth and steel for your soil and code.',
    },
    {
      id: 'lintels',
      label: 'Lintels over openings',
      columns: ['Opening', 'Host wall', 'Clear span (m)', 'Lintel length (m)', 'Suggested section'],
      rows: t.walls.flatMap((row) =>
        row.openings.map((opening, index) => [
          `${opening.label} ${index + 1}`,
          name(row.id),
          n(opening.width),
          n(opening.width + 2 * a.LINTEL_BEARING),
          `${n(row.thickness * 1000, 0)} mm × 150 mm reinforced concrete`,
        ]),
      ),
      note: 'Bearing 300 mm each side is the rule of thumb for spans under 2 m; anything wider needs an engineer.',
    },
    {
      id: 'roof',
      label: 'Roof',
      columns: ['Form', 'Pitch (°)', 'Area (m²)', 'Timber (m³)', 'Covering (m²)'],
      rows: [
        [
          t.roofShape,
          n(t.roofPitch, 0),
          n(t.roofArea),
          n(t.roofArea * a.TIMBER_M3_PER_ROOF_M2),
          n(t.roofArea * 1.07),
        ],
      ],
      note: 'Rafter spacing 600 mm is assumed; trusses must be built to a supplier’s span table.',
    },
    {
      id: 'openings',
      label: 'Openings schedule',
      columns: ['Kind', 'Host wall', 'Width (m)', 'Height (m)'],
      rows: t.walls.flatMap((row) =>
        row.openings.map((opening) => [opening.label, name(row.id), n(opening.width), n(opening.height)]),
      ),
    },
    {
      id: 'services',
      label: 'Services points per room',
      columns: ['Room', 'Floor', 'Area (m²)', 'Electrical points', 'Plumbing points'],
      rows: t.rooms.map((room) => [
        room.name || 'Room',
        room.levelName,
        n(room.area),
        3,
        room.wet ? 4 : /kitchen/i.test(room.name) ? 2 : 0,
      ]),
    },
    {
      id: 'finishes',
      label: 'Floor finishes by room',
      columns: ['Room', 'Floor', 'Floor area (m²)'],
      rows: t.rooms.map((room) => [room.name || 'Room', room.levelName, n(room.area)]),
    },
  ]
  return tables.filter((table) => table.rows.length > 0)
}
