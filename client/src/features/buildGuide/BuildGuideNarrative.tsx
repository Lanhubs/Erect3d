import { useEffect, useState } from 'react'
import { BillingUpgradeLink } from '../../cloud/BillingUpgradeLink'
import { api, capabilities } from '../../cloud/api'
import { waitForJob } from '../../cloud/jobs'
import { AI_DISCLAIMER } from '../../buildGuide/disclaimer'
import { rateCard } from '../../buildGuide/rates'
import { applyAdvice, isKnownRate, type RateAdvice } from '../../buildGuide/advice'
import type { BuildPlan, GuidePhase } from '../../buildGuide/types'

type Section = { phaseId: string; narrative: string }
type Narrative = { sections: Section[]; rateAdvice?: RateAdvice[] }

const WAITING = {
  limitMs: 180000,
  failure: (code: string | null) =>
    code === 'PROVIDER_UNAVAILABLE'
      ? 'The AI service did not answer. Your guide is unchanged.'
      : 'The AI service could not finish this. Your guide is unchanged.',
  patience: 'The AI service is taking longer than expected. Try again in a moment.',
}

/**
 * The optional AI layer. It writes prose and proposes rate adjustments; it
 * never changes a quantity or a price on its own. Nothing it writes is stored
 * in the project document — the user accepts or rejects each suggestion.
 */
export function BuildGuideNarrative({
  projectId,
  guide,
  draft,
  setDraft,
  readOnly,
  onSave,
  initialNarrative,
}: {
  projectId: string
  guide: GuidePhase[]
  draft: BuildPlan
  setDraft: (plan: BuildPlan) => void
  readOnly: boolean
  onSave: (plan: BuildPlan) => void
  initialNarrative?: Narrative
}) {
  const [enabled, setEnabled] = useState<boolean | null>(null),
    [notes, setNotes] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [result, setResult] = useState<Narrative | null>(initialNarrative ?? null),
    [decided, setDecided] = useState<Record<string, 'accepted' | 'rejected'>>({})
  useEffect(() => {
    if (initialNarrative) setResult(initialNarrative)
  }, [initialNarrative])
  useEffect(() => {
    let alive = true
    capabilities()
      .then((features) => alive && setEnabled(Boolean(features.buildGuideAi)))
      .catch(() => alive && setEnabled(false))
    return () => {
      alive = false
    }
  }, [])
  if (enabled === null || enabled === false) return null
  const run = async () => {
    setBusy(true)
    setError('')
    try {
      const accepted = await api.request<{ jobId: string }>(
        `/projects/${encodeURIComponent(projectId)}/build-guide/narrative`,
        'POST',
        notes.trim() ? { notes: notes.trim() } : {},
        crypto.randomUUID(),
      )
      const narrative = await waitForJob<Narrative>(projectId, accepted.jobId, WAITING)
      setResult(narrative)
      setDecided({})
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The AI service did not answer.')
    } finally {
      setBusy(false)
    }
  }
  const card = rateCard(draft.country)
  const known = (key: string) => isKnownRate(card, key)
  const accept = (advice: RateAdvice) => {
    const next = applyAdvice(draft, advice, card)
    if (next === draft) return
    setDraft(next)
    onSave(next)
    setDecided((current) => ({ ...current, [advice.key]: 'accepted' }))
  }
  const label = (key: string) =>
    card.materials[key]?.label || card.labour[key]?.label || card.trades[key]?.label || key
  return (
    <section className="build-guide-ai">
      <h3>AI-assisted notes (optional)</h3>
      <p className="build-guide-note">{AI_DISCLAIMER}</p>
      {!result && (
        <>
          <label className="build-guide-note">
            Anything the AI should know (optional)
            <textarea
              value={notes}
              maxLength={1200}
              rows={2}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="e.g. the plot is behind a hill, the mason has never poured a slab, rains start in April"
            />
          </label>
          <div className="build-guide-actions">
            <button className="primary" disabled={busy} onClick={run}>
              {busy ? 'Writing…' : 'Write AI-assisted notes'}
            </button>
          </div>
          {error && (
            <p className="build-guide-warning">
              {error}
              <BillingUpgradeLink message={error} />
            </p>
          )}
        </>
      )}
      {result && (
        <>
          {result.sections.map((section) => {
            const phase = guide.find((entry) => entry.id === section.phaseId)
            return (
              <article key={section.phaseId} className="build-guide-ai-section">
                <h4>{phase?.label ?? section.phaseId}</h4>
                <p>{section.narrative}</p>
              </article>
            )
          })}
          {result.rateAdvice?.length ? (
            <div>
              <h4>Suggested price changes</h4>
              <p className="build-guide-note">
                The AI may only suggest a new range with a reason. Nothing changes until you accept it, and
                your prices stay editable in “Rates & assumptions”.
              </p>
              <table className="build-guide-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Suggested range</th>
                    <th>Reason</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {result.rateAdvice.map((advice) => (
                    <tr key={advice.key}>
                      <td>{label(advice.key)}</td>
                      <td className="num">
                        {advice.low.toLocaleString('en')} to {advice.high.toLocaleString('en')}
                      </td>
                      <td>{advice.reason}</td>
                      <td>
                        {!known(advice.key) ? (
                          <span className="build-guide-warning">Unknown line, ignored</span>
                        ) : decided[advice.key] === 'accepted' ? (
                          <span className="build-guide-note">Accepted</span>
                        ) : decided[advice.key] === 'rejected' ? (
                          <span className="build-guide-note">Rejected</span>
                        ) : (
                          <>
                            <button disabled={readOnly} onClick={() => accept(advice)}>
                              Accept
                            </button>
                            <button
                              onClick={() =>
                                setDecided((current) => ({ ...current, [advice.key]: 'rejected' }))
                              }
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="build-guide-actions">
            <button onClick={() => setResult(null)}>Discard these notes</button>
            {error && <span className="build-guide-warning">{error}</span>}
          </div>
        </>
      )}
    </section>
  )
}
