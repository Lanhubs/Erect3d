import { expect, test } from 'bun:test'
import { createQwenFetch } from '../src/modules/ai/qwen-fetch'
import { QwenProvider } from '../src/modules/ai/qwen'
import { normalizeQwenWire } from '../src/modules/ai/qwen-normalize'

/** Build the non-streaming ChatCompletion body required for Qwen compatible mode. */
const completionResponse = (
  content: string,
  options: { finishReason?: string; usage?: Record<string, number> } = {},
) =>
  Response.json({
    id: 'chatcmpl-test',
    object: 'chat.completion',
    created: 0,
    model: 'qwen3.8-max',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content },
        finish_reason: options.finishReason || 'stop',
      },
    ],
    usage: options.usage,
  })

test('qwenFetch injects enable_thinking=false when unset and recomputes content-length', async () => {
  const seen: Array<{ url: string; body: any; contentLength: string | null }> = []
  const fetcher = createQwenFetch(async (input, init) => {
    const headers = new Headers(init?.headers)
    seen.push({
      url: String(input),
      body: JSON.parse(String(init?.body)),
      contentLength: headers.get('content-length'),
    })
    return Response.json({ ok: true })
  })

  await fetcher('https://token-plan.maas.qwencloudapi.com/compatible-mode/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': '12' },
    body: JSON.stringify({ model: 'qwen3.8-max', messages: [] }),
  })

  expect(seen).toHaveLength(1)
  expect(seen[0].body.enable_thinking).toBe(false)
  expect(seen[0].contentLength).toBeNull()
})

test('QwenProvider passes json_schema and sanitizes zeroed pitchDegrees and scale knownMetres', async () => {
  const bodies: any[] = []
  const provider = new QwenProvider('test-key', 'https://example.test/v1')
  ;(provider as any).client.fetch = async (_input: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)))
    const content = JSON.stringify({
      coordinatesVersion: 1,
      coordinateSystem: 'normalized-image-top-left',
      candidates: [],
      warnings: [],
      understanding: {
        buildingType: 'house',
        footprint: [],
        conventions: [],
        circulation: [],
        uncertainties: [],
        scale: {
          a: { x: 0, y: 0 },
          b: { x: 0, y: 0 },
          knownMetres: 0,
          origin: 'inferred',
          evidence: 'none',
        },
        roofIntent: {
          form: 'unknown',
          pitchDegrees: 0,
          origin: 'inferred',
          evidence: 'none',
        },
      },
    })
    return completionResponse(content, {
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    })
  }

  const result = await provider.interpret(
    {
      pass: 'structure',
      model: 'qwen3.8-max',
      bytes: Buffer.from([1, 2, 3]),
      mime: 'image/png',
      width: 100,
      height: 100,
      candidates: [],
    },
    AbortSignal.timeout(5000),
  )

  expect(bodies[0].response_format?.type).toBe('json_schema')
  expect(result.proposal.understanding?.scale).toBeUndefined()
  expect(result.proposal.understanding?.roofIntent?.pitchDegrees).toBeUndefined()
})

test('QwenProvider logs the raw response when schema validation fails', async () => {
  const provider = new QwenProvider('test-key', 'https://example.test/v1'),
    response = JSON.stringify({ notAPlan: true }),
    logCalls: unknown[][] = []
  ;(provider as any).client.fetch = async () => completionResponse(response)
  const originalLog = console.log
  console.log = (...args) => {
    logCalls.push(args)
  }
  try {
    await expect(
      provider.interpret(
        {
          pass: 'structure',
          model: 'qwen3.8-max',
          bytes: Buffer.from([1, 2, 3]),
          mime: 'image/png',
          width: 100,
          height: 100,
          candidates: [],
        },
        AbortSignal.timeout(5000),
      ),
    ).rejects.toMatchObject({ code: 'AI_SCHEMA_MISMATCH' })
  } finally {
    console.log = originalLog
  }
  expect(logCalls.flat()).toContain(response)
})

test('QwenProvider honors custom baseURL and transport', () => {
  const provider = new QwenProvider('k', 'https://custom-qwen.example/v1')
  expect((provider as any).client.baseURL).toBe('https://custom-qwen.example/v1')
  const transport = async () => Response.json({ ok: true })
  const providerWithTransport = new QwenProvider('k', transport as any)
  expect((providerWithTransport as any).client.fetch).toBe(transport)
})

test('normalizeQwenWire expands single-point room sourceCoordinates from sourceBounds', () => {
  const normalized = normalizeQwenWire({
    sourceFeatureInventory: [
      {
        id: 'room-1',
        category: 'room',
        sourceCoordinates: [{ x: 0.25, y: 0.5 }],
        sourceBounds: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
      },
    ],
  }) as any
  expect(normalized.sourceFeatureInventory[0].sourceCoordinates).toHaveLength(4)

  const filtered = normalizeQwenWire(
    {
      sourceFeatureInventory: [
        {
          id: 'room-1',
          category: 'room',
          sourceCoordinates: [{ x: 0.25, y: 0.5 }],
          sourceBounds: { x: 0.1, y: 0.2, width: 0.3, height: 0.6 },
          sourceEvidenceIds: ['text-guest', 'ocr-1'],
          relationships: [{ featureId: 'missing-id', relation: 'adjacent-to', evidence: 'none' }],
          modelCoverage: 'represented',
          representedCandidateIds: ['invented-id'],
          representedSystemIds: [],
        },
      ],
      architecturalRequirements: {
        typology: 'house',
        systems: [
          {
            id: 'sys-1',
            name: 'Porch',
            kind: 'articulation',
            profile: 'veranda',
            origin: 'detected',
            evidence: 'porch',
            parameters: { height: 3, thickness: null, depth: 2 },
          },
        ],
      },
    },
    { sourceIds: new Set(['ocr-1']), candidateKinds: new Map(), systems: new Map() },
  ) as any
  expect(filtered.sourceFeatureInventory[0].sourceEvidenceIds).toEqual(['ocr-1'])
  expect(filtered.sourceFeatureInventory[0].relationships).toEqual([])
  expect(filtered.sourceFeatureInventory[0].modelCoverage).toBe('ambiguous')
  expect(filtered.sourceFeatureInventory[0].uncertaintyNotes.length).toBeGreaterThan(0)
  expect(filtered.architecturalRequirements.systems[0].parameters).toEqual({
    height: 3,
    depth: 2,
    thickness: 0.2,
    spacing: 3,
  })

  const compact = normalizeQwenWire({
    buildingType: 'house',
    walls: [],
    coordinatesVersion: 1,
    coordinateSystem: 'normalized-image-top-left',
    needsReview: true,
  }) as any
  expect(compact.coordinatesVersion).toBeUndefined()
  expect(compact.coordinateSystem).toBeUndefined()
  expect(compact.needsReview).toBeUndefined()

  const stage3 = normalizeQwenWire(
    {
      architecturalFeatures: [
        {
          id: 'feat_porch_main',
          category: 'porch',
          sourceCoordinates: [{ x: 0.4, y: 0.1 }],
          sourceBounds: { x: 0.4, y: 0.1, width: 0.2, height: 0.1 },
          sourceEvidenceIds: [],
          representedCandidateIds: ['room_porch_main'],
          representedSystemIds: ['sys_porch_main_canopy'],
          modelCoverage: 'represented',
          interpretationStatus: 'confirmed',
          uncertaintyNotes: [],
        },
        {
          id: 'feat_overhead_porch_main',
          category: 'overhead-cover',
          sourceCoordinates: [
            { x: 0.4, y: 0.1 },
            { x: 0.6, y: 0.2 },
          ],
          sourceBounds: { x: 0.4, y: 0.1, width: 0.2, height: 0.1 },
          sourceEvidenceIds: [],
          representedCandidateIds: [],
          representedSystemIds: ['sys_porch_main_canopy'],
          modelCoverage: 'represented',
          interpretationStatus: 'confirmed',
          uncertaintyNotes: [],
        },
      ],
    },
    {
      sourceIds: new Set(['bnd_porch_main']),
      candidateKinds: new Map([['room_porch_main', 'room']]),
      systems: new Map([
        ['sys_porch_main_canopy', { kind: 'articulation', profile: 'canopy', boundaryId: 'bnd_porch_main' }],
      ]),
      inventory: [
        {
          id: 'sf_missing_room',
          category: 'room',
          subtype: 'bedroom',
          sourceCoordinates: [
            { x: 0.1, y: 0.1 },
            { x: 0.3, y: 0.1 },
            { x: 0.3, y: 0.3 },
            { x: 0.1, y: 0.3 },
          ],
          sourceBounds: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
          estimatedDimensions: { widthMetres: 3, depthMetres: 3, heightMetres: 2.7 },
          orientationDegrees: 0,
          associatedSpaceFeatureId: null,
          levelLabel: 'Ground',
          sourceEvidenceIds: [],
          representedCandidateIds: [],
          representedSystemIds: [],
          relationships: [],
          confidence: 0.8,
          interpretationStatus: 'confirmed',
          modelCoverage: 'not-assessed',
          evidence: 'Bedroom label',
          uncertaintyNotes: [],
        },
      ],
    },
  ) as any
  expect(stage3.architecturalFeatures[0].representedCandidateIds).toEqual([])
  expect(stage3.architecturalFeatures[0].representedSystemIds).toEqual([])
  expect(stage3.architecturalFeatures[0].modelCoverage).toBe('ambiguous')
  expect(stage3.architecturalFeatures[1].representedSystemIds).toEqual([])
  expect(stage3.architecturalFeatures[1].modelCoverage).toBe('ambiguous')
  expect(stage3.architecturalFeatures[1].uncertaintyNotes.length).toBeGreaterThan(0)
  expect(
    stage3.architecturalFeatures.some(
      (f: any) => f.id === 'sf_missing_room' && f.modelCoverage === 'missing',
    ),
  ).toBe(true)
})

test('QwenProvider retries once on fast transient multimodal timeout', async () => {
  const provider = new QwenProvider('test-key', 'https://example.test/v1')
  let calls = 0
  ;(provider as any).client.fetch = async () => {
    calls++
    if (calls === 1) {
      return Response.json(
        { error: { message: 'Download multimodal file timed out', code: 'invalid_parameter_error' } },
        { status: 400 },
      )
    }
    const content = JSON.stringify({
      coordinatesVersion: 1,
      coordinateSystem: 'normalized-image-top-left',
      candidates: [],
      warnings: [],
    })
    return completionResponse(content)
  }

  const res = await provider.interpret(
    {
      pass: 'structure',
      model: 'qwen3.8-max',
      bytes: Buffer.from([1, 2, 3]),
      mime: 'image/png',
      width: 100,
      height: 100,
      candidates: [],
    },
    AbortSignal.timeout(10_000),
  )
  expect(calls).toBe(2)
  expect(res.proposal.candidates).toEqual([])
})

test('normalizeQwenWire resolves sf_* inventory IDs in labelReadings.candidateIds to room_* candidates', () => {
  const normalized = normalizeQwenWire({
    candidates: [{ id: 'room_garage_3car', kind: 'room', points: [] }],
    labelReadings: [
      {
        sourceId: 'source_text_6',
        role: 'space',
        reading: '3 CAR GARAGE',
        candidateIds: ['sf_garage_3car'],
        reason: 'Garage label',
      },
    ],
  }) as any
  expect(normalized.labelReadings[0].candidateIds).toEqual(['room_garage_3car'])
})

test('normalizeQwenWire clamps out-of-range feature sourceBounds, zero dimensions, and degenerate stair landings', () => {
  const normalized = normalizeQwenWire({
    sourceFeatureInventory: [
      {
        id: 'sf_stair_1',
        category: 'stair',
        subtype: '',
        sourceCoordinates: [{ x: 1.05, y: -0.02 }],
        sourceBounds: { x: 0.9, y: 0.8, width: 0.25, height: 0.3 },
        estimatedDimensions: { widthMetres: 0, depthMetres: -1, heightMetres: 3 },
        orientationDegrees: 400,
        associatedSpaceFeatureId: 'bad id!',
        levelLabel: '',
        sourceEvidenceIds: [],
        representedCandidateIds: [],
        representedSystemIds: [],
        relationships: [],
        confidence: 1.2,
        interpretationStatus: 'confirmed',
        modelCoverage: 'not-assessed',
        evidence: '',
        uncertaintyNotes: [''],
        stair: {
          classification: 'straight',
          direction: 'ascending',
          treadCount: 12,
          estimatedWidthMetres: 1.1,
          landingPositions: [
            {
              sourceCoordinates: [
                { x: 0.1, y: 0.1 },
                { x: 0.2, y: 0.1 },
              ],
              sourceBounds: { x: 0.1, y: 0.1, width: 0.1, height: 0 },
            },
          ],
          openingBoundary: {
            sourceCoordinates: [{ x: 0.1, y: 0.1 }],
            sourceBounds: { x: 0.1, y: 0.1, width: 0, height: 0 },
          },
          connectedLevels: [{ fromLevel: null, toLevel: null, status: 'ambiguous', evidence: 'none' }],
          connectionRequirements: [],
        },
      },
    ],
  }) as any
  const sf = normalized.sourceFeatureInventory[0]
  expect(sf.sourceBounds.x + sf.sourceBounds.width).toBeLessThanOrEqual(1)
  expect(sf.sourceBounds.y + sf.sourceBounds.height).toBeLessThanOrEqual(1)
  expect(sf.estimatedDimensions).toEqual({ widthMetres: null, depthMetres: null, heightMetres: 3 })
  expect(sf.levelLabel).toBeNull()
  expect(sf.stair.landingPositions).toEqual([])
  expect(sf.stair.openingBoundary).toBeNull()
  expect(sf.stair.connectedLevels).toEqual([])
})

test('QwenProvider rejects a truncated reconstruction instead of publishing empty structure', async () => {
  const provider = new QwenProvider('test-key', 'https://example.test/v1')
  ;(provider as any).client.fetch = async () =>
    completionResponse('{"walls":[', { finishReason: 'length' })
  await expect(
    provider.interpret(
      {
        pass: 'reconstruct-model',
        model: 'qwen3.8-max',
        bytes: Buffer.from([1, 2, 3]),
        mime: 'image/png',
        width: 100,
        height: 100,
        candidates: [],
      },
      AbortSignal.timeout(5000),
    ),
  ).rejects.toMatchObject({ code: 'AI_RESPONSE_LIMIT' })
})
