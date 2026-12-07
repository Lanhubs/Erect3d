import { expect, test } from 'bun:test'
import { isSubscriptionErrorMessage } from '../src/cloud/BillingUpgradeLink'

test('isSubscriptionErrorMessage detects 402 paywall messages without triggering on normal errors', () => {
  expect(
    isSubscriptionErrorMessage(
      'Your free introductory AI allowance is used. Choose a paid plan to continue.',
    ),
  ).toBe(true)
  expect(
    isSubscriptionErrorMessage(
      'Construction Guide generation requires an active subscription with available guide credits.',
    ),
  ).toBe(true)
  expect(isSubscriptionErrorMessage('Temporary network error while reaching the service.')).toBe(false)
})
