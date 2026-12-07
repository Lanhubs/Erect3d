const SUBSCRIPTION_ERROR_PATTERN =
  /free introductory|paid plan|active subscription|guide credits|subscription required/i

export function isSubscriptionErrorMessage(message?: string | null): boolean {
  return Boolean(message && SUBSCRIPTION_ERROR_PATTERN.test(message))
}

export function BillingUpgradeLink({ message, required }: { message?: string | null; required?: boolean }) {
  if (!required && !isSubscriptionErrorMessage(message)) return null
  return (
    <span className="billing-upgrade-link">
      {' '}
      <a href="/subscribe/personal">Upgrade plan</a> · <a href="/#pricing">Compare plans</a>
    </span>
  )
}
