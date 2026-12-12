import { expect, test } from 'bun:test'
import { canRetainCompletedStructure, isOptionalAnalysisPass } from '../src/workers/pass-failure'

test('secondary architectural review failures retain completed structure without hiding cancellation', () => {
  expect(isOptionalAnalysisPass('source-architectural-interpretation')).toBe(true)
  expect(isOptionalAnalysisPass('architecture-completion')).toBe(true)
  expect(isOptionalAnalysisPass('native-measurement-audit-1')).toBe(true)
  expect(isOptionalAnalysisPass('reconstruct-model')).toBe(false)

  expect(canRetainCompletedStructure('source-architectural-interpretation', new AbortController().signal)).toBe(
    true,
  )
  expect(
    canRetainCompletedStructure(
      'source-architectural-interpretation',
      AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')),
    ),
  ).toBe(true)
  expect(canRetainCompletedStructure('reconstruct-model', new AbortController().signal)).toBe(false)

  const cancelled = new AbortController()
  cancelled.abort(new DOMException('Cancelled by user', 'AbortError'))
  expect(canRetainCompletedStructure('source-architectural-interpretation', cancelled.signal)).toBe(false)
})
