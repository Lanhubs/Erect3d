import { describe, expect, test } from 'bun:test'
import { verifyBachsWebhook } from '../src/modules/billing/bachs'

describe('verifyBachsWebhook', () => {
  test('is exported from the billing module', () => {
    expect(typeof verifyBachsWebhook).toBe('function')
  })
})
