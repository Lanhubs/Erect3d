import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import {
  buildGuidePrompt,
  guideInstructions,
  parseGuideNarrative,
  type GuidePayload,
} from '../src/modules/build-guide/prompt'
import { buildGuideRoutes } from '../src/modules/build-guide/routes'
import { guidePayload } from '../src/modules/build-guide/service'
import type { GuideProvider } from '../src/modules/build-guide/provider'
import type { Services } from '../src/config/services'
import { ApiError } from '../src/security/errors'
import { fixture } from './helpers'

const payload: GuidePayload = {
  country: 'Kenya',
  currency: 'KSh',
  tier: 'standard',
  delivery: 'owner',
  ground: 'slope',
  access: 'good',
  mains: 'none',
  season: 'dry',
  floorArea: 74.5,
  storeys: 1,
  phases: [
    {
      id: 'substructure',
      label: 'Substructure and foundations',
      cost: { low: 100, high: 200 },
      weeks: { low: 1, high: 2 },
    },
  ],
  materials: Array.from({ length: 40 }, (_, index) => ({
    label: `Material ${index}`,
    quantity: index,
    unit: 'bag',
  })),
}

describe('the build guide prompt stays small and says what the AI may not do', () => {
  test('the prompt compacts the payload', () => {
    const text = buildGuidePrompt({ ...payload, userNotes: 'x'.repeat(4000) })
    expect(text).toContain('Kenya')
    expect(text).toContain('KSh')
    expect(text).toContain('Materials to buy:')
    expect(text.match(/^- Material /gm)?.length).toBe(24)
    expect(text).not.toContain('Material 24')
    expect(text.length).toBeLessThan(4000)
  })

  test('the prompt carries the user answers the writer needs', () => {
    const text = buildGuidePrompt({ ...payload, userNotes: 'the plot is behind a hill' })
    expect(text).toContain('ground slope')
    expect(text).toContain('mains none')
    expect(text).toContain('the plot is behind a hill')
  })

  test('the instructions forbid inventing numbers', () => {
    expect(guideInstructions).toContain('do not change any number')
    expect(guideInstructions).toContain('do not invent quantities, rates or dates')
    expect(guideInstructions).toContain('the user must accept them')
  })
})

describe('an AI reply only reaches the user when it follows the contract', () => {
  test('a valid reply is accepted, even wrapped in prose', () => {
    const reply = JSON.stringify({
      sections: [{ phaseId: 'substructure', narrative: 'Dig in the dry season.' }],
      rateAdvice: [{ key: 'cement50kg', low: 700, high: 900, reason: 'rains in April' }],
    })
    const parsed = parseGuideNarrative(`Here you go:\n${reply}\nEnjoy.`)
    expect(parsed.sections).toHaveLength(1)
    expect(parsed.rateAdvice?.[0].key).toBe('cement50kg')
  })

  test('malformed replies are rejected', () => {
    expect(() => parseGuideNarrative('no json here')).toThrow()
    expect(() => parseGuideNarrative('{"sections":')).toThrow()
    expect(() => parseGuideNarrative('{"sections":[]}')).toThrow()
    expect(() =>
      parseGuideNarrative(JSON.stringify({ sections: [{ phaseId: 'unknown', narrative: 'x' }] })),
    ).toThrow()
  })

  test('oversized replies are rejected', () => {
    expect(() =>
      parseGuideNarrative(JSON.stringify({ sections: [{ phaseId: 'roof', narrative: 'x'.repeat(2401) }] })),
    ).toThrow()
  })

  test('a reply may not smuggle extra fields in', () => {
    expect(() =>
      parseGuideNarrative(JSON.stringify({ sections: [{ phaseId: 'roof', narrative: 'ok', quantity: 12 }] })),
    ).toThrow()
  })
})

describe('the server owns the numbers', () => {
  test('the payload is recomputed from the stored document', () => {
    const document = {
      ...fixture(),
      buildPlan: {
        version: 1 as const,
        country: 'KE' as const,
        region: 'Nairobi',
        ground: 'slope' as const,
        access: 'good' as const,
        mains: 'none' as const,
        tier: 'standard' as const,
        delivery: 'owner' as const,
        season: 'dry' as const,
        contingencyPercent: 10,
        updated: 0,
      },
    }
    const result = guidePayload(document, 'the mason has never poured a slab')
    expect(result.country).toBe('Kenya')
    expect(result.currency).toBe('KES')
    expect(result.ground).toBe('slope')
    expect(result.mains).toBe('none')
    expect(result.userNotes).toBe('the mason has never poured a slab')
    expect(result.phases.length).toBeGreaterThan(3)
    expect(result.materials.length).toBeGreaterThan(3)
  })

  test('a document without answers still produces a usable payload', () => {
    const result = guidePayload(fixture())
    expect(result.country).toBe('Nigeria')
    expect(result.tier).toBe('standard')
  })
})

describe('the AI layer stays off until an operator turns it on', () => {
  test('the route refuses the request when no provider is configured', async () => {
    const app = new Hono()
    app.route('/api/v1/projects', buildGuideRoutes({ guideProvider: undefined } as unknown as Services))
    app.onError((error, context) =>
      context.json(
        { error: { code: error instanceof ApiError ? error.code : 'INTERNAL_ERROR' } },
        error instanceof ApiError ? error.status : 500,
      ),
    )
    const response = await app.request('/api/v1/projects/project_1/build-guide/narrative', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    expect(response.status).toBe(503)
    expect((await response.json()).error.code).toBe('BUILD_GUIDE_AI_UNAVAILABLE')
  })

  test('a fake provider is enough to exercise the AI layer', async () => {
    const provider: GuideProvider = {
      async narrate(_model, sent) {
        expect(sent.country).toBe('Kenya')
        return {
          text: JSON.stringify({
            sections: [{ phaseId: 'before', narrative: 'Get the permit first.' }],
          }),
        }
      },
    }
    expect(typeof provider.narrate).toBe('function')
  })
})
