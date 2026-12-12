import { expect, test } from 'bun:test'
import type { ArchitecturalComponent } from '../../client/src/domain/types'
import { architecturalComponent } from '../src/contracts/component'
import { projectSchema } from '../src/contracts/project'
import { fixture } from './helpers'

const component: ArchitecturalComponent = {
  id: 'component_beam_1',
  kind: 'beam',
  name: 'Galvanized I-beam',
  levelId: 'level_ground',
  start: { x: 0, z: 1 },
  end: { x: 4, z: 1 },
  position: { x: 2, z: 1 },
  rotation: 0,
  elevation: 2.8,
  length: 4,
  width: 0.2,
  height: 0.4,
  depth: 0.2,
  profile: 'i-section',
  flangeWidth: 0.2,
  flangeThickness: 0.015,
  webThickness: 0.01,
  material: 'steel-galvanized',
  color: '#788584',
  visible: true,
  locked: false,
  relationships: [
    {
      targetId: 'slab_1',
      targetKind: 'slab',
      attachmentType: 'bolted',
      offset: 0.1,
      constraints: ['bearing at both ends'],
    },
  ],
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_100,
}

test('project documents without components remain valid', () => {
  const project = fixture()
  expect(project.buildings[0].levels[0].components).toBeUndefined()
  expect(projectSchema.safeParse(project).success).toBe(true)
})

test('project documents persist semantic component parameters and relationships', () => {
  const project = fixture()
  const level = project.buildings[0].levels[0]
  level.components = [
    component,
    {
      ...component,
      id: 'component_stair_1',
      kind: 'straight-stair',
      name: 'Straight stair',
      profile: undefined,
      form: 'straight',
      riserHeight: 0.17,
      treadDepth: 0.28,
      landingLength: 1.2,
      landingWidth: 1.1,
      riserCount: 16,
      fromLevelId: level.id,
      toLevelId: 'level_first',
      startElevation: 0,
      endElevation: 2.72,
    },
    {
      ...component,
      id: 'component_footing_1',
      kind: 'footing',
      name: 'Pad footing',
      profile: undefined,
      foundationType: 'pad',
      thickness: 0.4,
    },
  ]

  const result = projectSchema.safeParse(project)
  expect(result.success).toBe(true)
  if (result.success) expect(result.data.buildings[0].levels[0].components).toEqual(level.components)
})

test('component contract rejects mesh payloads and unknown semantic values', () => {
  expect(
    architecturalComponent.safeParse({ ...component, mesh: { vertices: [0, 0, 0], indices: [0, 0, 0] } })
      .success,
  ).toBe(false)
  expect(architecturalComponent.safeParse({ ...component, kind: 'custom-mesh' }).success).toBe(false)
  expect(architecturalComponent.safeParse({ ...component, material: 'unobtainium' }).success).toBe(false)
})
