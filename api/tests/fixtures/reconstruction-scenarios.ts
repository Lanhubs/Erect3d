import type { Candidate } from '../../src/contracts/analysis'

const base = {
  confidence: 0.9,
  evidence: 'Visible in the labelled plan',
  uncertainties: [],
  needsReview: true as const,
}
const wall = (id: string, x1: number, y1: number, x2: number, y2: number): Candidate => ({
  ...base,
  id,
  kind: 'wall',
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
})
const room = (id: string, label: string, points: [number, number][]): Candidate => ({
  ...base,
  id,
  kind: 'room',
  label,
  points: points.map(([x, y]) => ({ x, y })),
})
const opening = (
  id: string,
  kind: 'door' | 'window',
  wallId: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Candidate => ({
  ...base,
  id,
  kind,
  wallId,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
})
const furniture = (
  id: string,
  furnitureType: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Candidate => ({
  ...base,
  id,
  kind: 'furniture',
  furnitureType,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
  ],
})

const outer = [
  wall('wall-top', 0.1, 0.1, 0.9, 0.1),
  wall('wall-right', 0.9, 0.1, 0.9, 0.7),
  wall('wall-bottom', 0.9, 0.7, 0.1, 0.7),
  wall('wall-left', 0.1, 0.7, 0.1, 0.1),
]
const flat = [
  ...outer,
  wall('wall-partition', 0.5, 0.1, 0.5, 0.7),
  room('room-left', 'Living', [
    [0.1, 0.1],
    [0.5, 0.1],
    [0.5, 0.7],
    [0.1, 0.7],
  ]),
  room('room-right', 'Bedroom', [
    [0.5, 0.1],
    [0.9, 0.1],
    [0.9, 0.7],
    [0.5, 0.7],
  ]),
  opening('door-entry', 'door', 'wall-bottom', 0.3, 0.7, 0.38, 0.7),
  opening('door-inner', 'door', 'wall-partition', 0.5, 0.3, 0.5, 0.38),
  opening('window-left', 'window', 'wall-top', 0.2, 0.1, 0.3, 0.1),
  opening('window-right', 'window', 'wall-top', 0.6, 0.1, 0.7, 0.1),
  furniture('table', 'dining-table', 0.6, 0.2, 0.7, 0.3),
  furniture('chair', 'dining-chair', 0.72, 0.2, 0.78, 0.3),
]
const cross = [
  ...outer,
  wall('partition-vertical', 0.5, 0.1, 0.5, 0.7),
  wall('partition-horizontal', 0.1, 0.4, 0.9, 0.4),
  room('room-tl', 'Study', [
    [0.1, 0.1],
    [0.5, 0.1],
    [0.5, 0.4],
    [0.1, 0.4],
  ]),
  room('room-tr', 'Kitchen', [
    [0.5, 0.1],
    [0.9, 0.1],
    [0.9, 0.4],
    [0.5, 0.4],
  ]),
  room('room-bl', 'Living', [
    [0.1, 0.4],
    [0.5, 0.4],
    [0.5, 0.7],
    [0.1, 0.7],
  ]),
  room('room-br', 'Bedroom', [
    [0.5, 0.4],
    [0.9, 0.4],
    [0.9, 0.7],
    [0.5, 0.7],
  ]),
  opening('door-entry', 'door', 'wall-bottom', 0.3, 0.7, 0.38, 0.7),
  opening('door-vertical', 'door', 'partition-vertical', 0.5, 0.25, 0.5, 0.33),
  opening('door-horizontal', 'door', 'partition-horizontal', 0.6, 0.4, 0.68, 0.4),
]
const duplicateTrace = [
  ...flat,
  wall('wall-top-dup', 0.1, 0.1, 0.9, 0.1),
  wall('wall-partition-dup', 0.5, 0.1, 0.5, 0.7),
]
const staggered = [
  ...outer,
  wall('partition-vertical', 0.4, 0.1, 0.4, 0.7),
  wall('partition-left', 0.1, 0.4, 0.4, 0.4),
  room('room-left-top', 'Bathroom', [
    [0.1, 0.1],
    [0.4, 0.1],
    [0.4, 0.4],
    [0.1, 0.4],
  ]),
  room('room-left-bottom', 'Hall', [
    [0.1, 0.4],
    [0.4, 0.4],
    [0.4, 0.7],
    [0.1, 0.7],
  ]),
  room('room-right', 'Living', [
    [0.4, 0.1],
    [0.9, 0.1],
    [0.9, 0.7],
    [0.4, 0.7],
  ]),
  opening('door-entry', 'door', 'wall-bottom', 0.15, 0.7, 0.23, 0.7),
  opening('door-bath', 'door', 'partition-left', 0.2, 0.4, 0.28, 0.4),
  opening('window-right', 'window', 'wall-right', 0.9, 0.3, 0.9, 0.4),
  furniture('table', 'dining-table', 0.6, 0.25, 0.7, 0.35),
]

export const reconstructionScenarios = {
  'clean-two-room-flat': flat,
  'cross-junction-four-rooms': cross,
  'duplicate-trace': duplicateTrace,
  'staggered-t-partitions': staggered,
}
export type ReconstructionScenario = keyof typeof reconstructionScenarios
