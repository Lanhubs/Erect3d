import { describe, expect, test } from 'bun:test'
import { buildPlanSchema, projectSchema } from '../src/contracts/project'
import { applyChanges } from '../src/modules/projects/patch'
import { fixture } from './helpers'

const buildPlan = {
  version: 1 as const,
  country: 'NG' as const,
  ground: 'flat' as const,
  access: 'good' as const,
  mains: 'connected' as const,
  tier: 'standard' as const,
  delivery: 'owner' as const,
  season: 'dry' as const,
  contingencyPercent: 10,
  updated: 0,
}

describe('the build guide answers ride in the project document', () => {
  test('a document with buildPlan validates', () => {
    const result = projectSchema.safeParse({ ...fixture(), buildPlan })
    expect(result.success).toBe(true)
  })

  test('documents without buildPlan stay valid', () => {
    expect(projectSchema.safeParse(fixture()).success).toBe(true)
  })

  test('malformed answers are rejected, not silently coerced', () => {
    expect(buildPlanSchema.safeParse({ ...buildPlan, country: 'FR' }).success).toBe(false)
    expect(buildPlanSchema.safeParse({ ...buildPlan, contingencyPercent: 500 }).success).toBe(false)
    expect(buildPlanSchema.safeParse({ ...buildPlan, extra: 1 }).success).toBe(false)
    expect(
      buildPlanSchema.safeParse({
        ...buildPlan,
        overrides: { cement50kg: { low: 5, high: 9 } },
      }).success,
    ).toBe(true)
  })

  test('document patches may set buildPlan at the top level', () => {
    const before = fixture()
    const patched = applyChanges(before, [{ action: 'put', path: ['buildPlan'], value: buildPlan }], 123)
    expect(patched.buildPlan).toEqual(buildPlan)
    const removed = applyChanges(patched, [{ action: 'delete', path: ['buildPlan'] }], 124)
    expect(removed.buildPlan).toBeUndefined()
  })

  test('immutable and unsafe paths stay rejected', () => {
    const before = fixture()
    expect(() => applyChanges(before, [{ action: 'put', path: ['id'], value: 'other' }], 1)).toThrow()
    expect(() =>
      applyChanges(before, [{ action: 'put', path: ['__proto__', 'polluted'], value: true }], 1),
    ).toThrow()
  })
})
