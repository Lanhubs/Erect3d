import { useEffect, useState } from 'react'
import { api } from './api'
import { useAccount } from './account'

export type BillingCreditSnapshot = {
  aiAvailable: number
  guideAvailable: number
  introRemaining: number
  planId: string | null
  periodEnd: string | null
}

export function useBillingCredits() {
  const user = useAccount((state) => state.user)
  const [snapshot, setSnapshot] = useState<BillingCreditSnapshot | null>(null)

  useEffect(() => {
    if (!user) {
      setSnapshot(null)
      return
    }
    let alive = true
    const load = () => {
      api
        .request<{
          credits?: { aiAvailable?: number; guideAvailable?: number; periodEnd?: string | null }
          introductory?: { remaining?: number }
          subscription?: { planId?: string } | null
        }>('/billing/status')
        .then((res) => {
          if (!alive) return
          setSnapshot({
            aiAvailable: res.credits?.aiAvailable ?? 0,
            guideAvailable: res.credits?.guideAvailable ?? 0,
            introRemaining: res.introductory?.remaining ?? 0,
            planId: res.subscription?.planId ?? null,
            periodEnd: res.credits?.periodEnd ?? null,
          })
        })
        .catch(() => {})
    }
    load()
    const onUpdated = () => load()
    window.addEventListener('billing-updated', onUpdated)
    return () => {
      alive = false
      window.removeEventListener('billing-updated', onUpdated)
    }
  }, [user?.id])

  return snapshot
}

export function AiCreditsBadge({ compact = false }: { compact?: boolean }) {
  const snapshot = useBillingCredits()
  if (!snapshot) return null
  const totalAi = snapshot.aiAvailable + snapshot.introRemaining
  const low = totalAi <= 3
  const label = `${totalAi} AI ${totalAi === 1 ? 'credit' : 'credits'} left`
  const title = [
    label,
    `${snapshot.guideAvailable} guide ${snapshot.guideAvailable === 1 ? 'credit' : 'credits'} left`,
    snapshot.planId ? `Plan: ${snapshot.planId}` : 'Free tier',
    snapshot.periodEnd ? `Renews ${new Date(snapshot.periodEnd).toLocaleDateString()}` : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <a
      href="/#billing"
      className={`ai-credits-badge${low ? ' low' : ''}${compact ? ' compact' : ''}`}
      title={title}
      aria-label={title}
    >
      <span>{label}</span>
      {low && <strong> · Renew</strong>}
    </a>
  )
}
