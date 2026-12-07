import { expect, test } from 'bun:test'
import { implyMissingDoors } from '../src/workers/imply-doors'
import { implyRoomFurniture } from '../src/workers/imply-furniture'
import { buildReconstruction } from '../src/modules/plan-analysis/reconstruction'
import { candidateSchema, type AnalysisInput, type Intelligence } from '../src/contracts/analysis'
import type { Project } from '../src/contracts/project'

const baseProposal = (): Intelligence => ({
  coordinatesVersion: 1,
  coordinateSystem: 'normalized-image-top-left',
  warnings: [],
  understanding: {
    buildingType: 'house',
    footprint: [
      { x: 0.1, y: 0.1 },
      { x: 0.7, y: 0.1 },
      { x: 0.7, y: 0.6 },
      { x: 0.1, y: 0.6 },
    ],
    levels: 1,
    assumptions: [],
  },
  candidates: [
    {
      id: 'w_mid',
      kind: 'wall',
      points: [
        { x: 0.4, y: 0.1 },
        { x: 0.4, y: 0.6 },
      ],
      thickness: 0.008,
      confidence: 0.9,
      needsReview: false,
      evidence: 'Partition',
      uncertainties: [],
    },
    {
      id: 'room_living',
      kind: 'room',
      label: 'LIVING ROOM',
      roomCategory: 'living',
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.4, y: 0.1 },
        { x: 0.4, y: 0.6 },
        { x: 0.1, y: 0.6 },
      ],
      confidence: 0.9,
      needsReview: false,
      evidence: 'Living room',
      uncertainties: [],
    },
    {
      id: 'room_bed',
      kind: 'room',
      label: 'M. BED',
      roomCategory: 'bedroom',
      points: [
        { x: 0.4, y: 0.1 },
        { x: 0.7, y: 0.1 },
        { x: 0.7, y: 0.6 },
        { x: 0.4, y: 0.6 },
      ],
      confidence: 0.9,
      needsReview: false,
      evidence: 'Master bedroom',
      uncertainties: [],
    },
  ],
})

test('implyMissingDoors adds an interior door on a shared partition wall for an enclosed room', () => {
  const result = implyMissingDoors(baseProposal(), 1000, 1000, 0.02)
  const implied = result.candidates.filter((c) => c.id.startsWith('implied_door_'))
  expect(implied.length).toBeGreaterThanOrEqual(1)
  expect(implied[0]).toMatchObject({ kind: 'door', origin: 'inferred', wallId: 'w_mid' })
})

test('implyRoomFurniture populates empty rooms with scaled furniture', () => {
  const result = implyRoomFurniture(baseProposal(), 1000, 1000, 0.02)
  const furn = result.candidates.filter((c) => c.kind === 'furniture')
  expect(furn.some((f) => f.furnitureType === 'sofa')).toBe(true)
  expect(furn.some((f) => f.furnitureType === 'bed')).toBe(true)
  for (const c of furn) expect(() => candidateSchema.parse(c)).not.toThrow()
})

test('canopy systems on pitched-roof levels are clamped below floorToFloorHeight', () => {
  const project: Project = {
    id: 'p1',
    name: 'House',
    units: 'm',
    modified: Date.now(),
    sources: [],
    buildings: [
      {
        id: 'b1',
        name: 'Main',
        levels: [
          {
            id: 'l1',
            name: 'Ground',
            elevation: 0,
            floorToFloorHeight: 2.85,
            slabThickness: 0.2,
            walls: [],
            doors: [],
            windows: [],
            rooms: [],
            stairs: [],
            columns: [],
            furniture: [],
            slabs: [],
          },
        ],
      },
    ],
  }
  const input: AnalysisInput = {
    sourceId: 's1',
    levelId: 'l1',
    calibration: {
      a: { x: 0, z: 0 },
      b: { x: 1000, z: 0 },
      knownMetres: 20,
      metresPerPixel: 0.02,
      method: 'auto',
    },
    options: { mode: 'full', purpose: 'rebuild', engine: 'backend', complex: false, cloudConsent: true },
    deterministicCandidates: [],
  }
  const proposal: Intelligence = {
    ...baseProposal(),
    candidates: [
      ...baseProposal().candidates,
      {
        id: 'bdy_porch',
        kind: 'architectural-boundary',
        points: [
          { x: 0.1, y: 0.6 },
          { x: 0.4, y: 0.6 },
          { x: 0.4, y: 0.7 },
          { x: 0.1, y: 0.7 },
        ],
        confidence: 0.9,
        needsReview: false,
        evidence: 'Porch canopy',
        uncertainties: [],
      },
    ],
    architecturalRequirements: {
      typology: 'house',
      systems: [
        {
          id: 'sys_porch',
          name: 'Porch Canopy',
          kind: 'articulation',
          profile: 'canopy',
          origin: 'detected',
          evidence: 'Porch',
          boundaryId: 'bdy_porch',
          parameters: { height: 3.2, depth: 2.0, thickness: 0.2, spacing: 3.0 },
        },
      ],
    },
  }
  const built = buildReconstruction(
    project,
    input,
    'a1',
    proposal,
    proposal.candidates,
    { width: 1000, height: 1000 },
    true,
  )
  const canopy = built.buildings[0].systems?.systems.find((s) => s.kind === 'articulation') as any
  expect(canopy.height).toBeLessThan(2.85)
})
