import { expect, test } from 'bun:test'
import {
  analysisRequest,
  panelSettings,
  recentQuery,
  recordedSettings,
  sameRequestSettings,
  type AnalysisSettings,
} from '../src/cloud/analysisSettings'

const panel = panelSettings({
  mode: 'full',
  complex: false,
  purpose: 'rebuild',
  engine: 'backend',
  strategy: 'direct',
  designMode: 'creative',
  architectureCompletion: false,
  referenceAssetId: 'asset_1',
  region: { x: 0, y: 0, width: 1, height: 1 },
})

test('one panel state describes the options a request carries and the settings it is known by', () => {
  expect(panel.options.cloudConsent).toBe(true)
  expect(panel.options.styleReferenceAssetId).toBe('asset_1')
  expect(panel.settings).toEqual({
    engine: 'backend',
    purpose: 'rebuild',
    designMode: 'creative',
    styleReferenceAssetId: 'asset_1',
    region: { x: 0, y: 0, width: 1, height: 1 },
  })
})

test('a remembered request describes the same plan only when architecture, reference and region agree', () => {
  const current: AnalysisSettings = panel.settings
  expect(sameRequestSettings(undefined, current)).toBe(true)
  expect(sameRequestSettings({ ...current }, current)).toBe(true)
  expect(sameRequestSettings({ ...current, designMode: 'faithful' }, current)).toBe(false)
  expect(sameRequestSettings({ ...current, styleReferenceAssetId: undefined }, current)).toBe(false)
  expect(sameRequestSettings({ ...current, region: { x: 0, y: 0, width: 0.5, height: 1 } }, current)).toBe(
    false,
  )
  expect(sameRequestSettings({ ...current, engine: 'hybrid' }, current)).toBe(true)
})

test('the recorded settings of a request stand for it, and a request nobody remembers stands for the current one', () => {
  const current = panel.settings
  expect(recordedSettings(undefined, current)).toEqual(current)
  expect(recordedSettings({ ...current, designMode: 'faithful' }, current)).toEqual({
    ...current,
    designMode: 'faithful',
  })
  expect(recordedSettings({ engine: 'backend', purpose: 'rebuild' }, current)).toEqual({
    engine: 'backend',
    purpose: 'rebuild',
    designMode: 'creative',
    styleReferenceAssetId: undefined,
    region: undefined,
  })
})

test('the lookup states the settings, and the request carries them', () => {
  const query = recentQuery('source_1', 'level_1', panel.options)
  expect(query.get('sourceId')).toBe('source_1')
  expect(JSON.parse(query.get('options')!).designMode).toBe('creative')
  const request = analysisRequest({
    assetId: 'asset_2',
    sourceId: 'source_1',
    levelId: 'level_1',
    calibration: { knownMetres: 12 },
    alignment: { x: 0, z: 0 },
    deterministicCandidates: [],
    options: panel.options,
  })
  expect(request.sourceAssetId).toBe('asset_2')
  expect(request.options).toEqual(panel.options)
})
